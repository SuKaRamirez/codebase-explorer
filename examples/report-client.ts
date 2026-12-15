import type { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { CallToolResultSchema } from '@modelcontextprotocol/sdk/types.js'

type Location = { file: string; line: number }
type Warning = { code: string; file?: string; line?: number }
type ToolFailure = { ok: false; error: { code: string; message: string; candidates?: string[] } }
type Success = {
  ok: true
  scanId: string
  scannedAt: string
  truncated: boolean
  warnings: Warning[]
  coverage: { analyzed: number; failed: number; excluded: { reason: string; count: number }[]; unresolved: number }
}
type Edge = { source: string; target: string; evidence: { line: number; kind: string }[] }
type ToolSuccess = {
  scan_repository: Success & { root: string; internalEdges: number }
  get_project_overview: Success & {
    folders: string[]
    technologies: { name: string; basis: 'declared' | 'imported'; at: Location }[]
    entries: { file: string; confidence: 'confirmed' | 'inferred'; reason: string; at: Location }[]
  }
  get_dependencies: Success & {
    file: string
    edges: Edge[]
    other: { category: 'external' | 'native' | 'unresolved'; name?: string; line: number }[]
  }
  generate_diagram: Success & { file: string; edges: Edge[]; mermaid: string }
}
type ToolName = keyof ToolSuccess
type ReportTools = Pick<Client, 'listTools' | 'callTool'>

const toolNames = ['scan_repository', 'get_project_overview', 'get_dependencies', 'generate_diagram'] as const
export const reportRequestOptions = { timeout: 60_000 }

export class ReportError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(`${code} · ${message}`)
    this.code = code
  }
}

async function call<N extends ToolName>(client: ReportTools, name: N, args: Record<string, string>): Promise<ToolSuccess[N]> {
  const result = await client.callTool({ name, arguments: args }, CallToolResultSchema, reportRequestOptions)
  // Tras listTools, el SDK valida structuredContent con el esquema anunciado.
  const data = result.structuredContent as ToolSuccess[N] | ToolFailure | undefined
  if (data?.ok === false && result.isError) {
    const { code, message, candidates } = data.error
    const options = candidates?.map(path => `\n- ${visible(path)}`).join('') ?? ''
    throw new ReportError(code, message + options)
  }
  if (data?.ok !== true || result.isError) {
    throw new ReportError('INVALID_TOOL_OUTPUT', `Respuesta inesperada de ${name}.`)
  }
  return data
}

export async function createReport(client: ReportTools, file: string): Promise<string> {
  const { tools } = await client.listTools(undefined, reportRequestOptions)
  for (const name of toolNames) {
    if (!tools.some(tool => tool.name === name && tool.outputSchema)) {
      throw new ReportError('MISSING_TOOL', `Falta ${name} o su esquema de salida.`)
    }
  }

  try {
    return await reportFromSnapshot(client, file)
  } catch (error) {
    if (error instanceof ReportError && error.code === 'SCAN_EXPIRED') return reportFromSnapshot(client, file)
    throw error
  }
}

async function reportFromSnapshot(client: ReportTools, file: string): Promise<string> {
  const scan = await call(client, 'scan_repository', { path: '.' })
  const { scanId, scannedAt } = scan

  function sameVersion<T extends Success>(data: T): T {
    if (data.scanId !== scanId || data.scannedAt !== scannedAt) {
      throw new ReportError('SCAN_EXPIRED', 'Las respuestas cambiaron de versión durante la consulta.')
    }
    return data
  }

  const overview = sameVersion(await call(client, 'get_project_overview', { scanId }))
  const dependencies = sameVersion(await call(client, 'get_dependencies', { scanId, file, direction: 'both' }))
  const diagram = sameVersion(await call(client, 'generate_diagram', { scanId, file: `./${dependencies.file}`, direction: 'both' }))
  return renderReport({ scan_repository: scan, get_project_overview: overview, get_dependencies: dependencies, generate_diagram: diagram })
}

function visible(value: string): string {
  return value.replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, char => `\\u{${char.codePointAt(0)!.toString(16)}}`)
}

function code(value: string): string {
  const label = visible(value)
  const fence = backticks(label, 1)
  return /^ | $|^`|`$/.test(label) ? `${fence} ${label} ${fence}` : `${fence}${label}${fence}`
}

function backticks(text: string, minimum: number): string {
  let length = minimum
  for (const [run] of text.matchAll(/`+/g)) length = Math.max(length, run.length + 1)
  return '`'.repeat(length)
}

function at(file: string, line?: number): string {
  return code(line === undefined ? file : `${file}:${line}`)
}

function bullets(items: string[], empty: string): string {
  return items.length ? items.map(item => `- ${item}`).join('\n') : empty
}

function renderReport(results: ToolSuccess): string {
  const { scan_repository: scan, get_project_overview: overview, get_dependencies: dependencies, generate_diagram: diagram } = results
  const { coverage } = scan
  const truncations = toolNames.filter(name => results[name].truncated)
  const warnings = [...new Set(toolNames.flatMap(name => results[name].warnings.map(warning =>
    warning.file ? `${code(warning.code)} en ${at(warning.file, warning.line)}` : code(warning.code))))]
  const categories = { external: 'Paquete externo', native: 'Módulo nativo', unresolved: 'Destino desconocido' }
  const evidence = diagram.edges.map(({ source, target, evidence }) =>
    `${code(source)} → ${code(target)} · ${evidence.map(({ line, kind }) => `${code(kind)} en ${at(source, line)}`).join(', ')}`)
  const fence = backticks(diagram.mermaid, 3)

  return [
    '# Informe de Codebase Explorer',
    '## Alcance',
    `- Carpeta analizada dentro de la raíz autorizada ${code(scan.root)}\n- Archivo ${code(dependencies.file)}\n- Análisis ${code(scan.scanId)} del ${code(scan.scannedAt)} (UTC)`,
    '## Cobertura',
    `- Archivos analizados: ${coverage.analyzed}\n- Archivos con fallos: ${coverage.failed}\n- Relaciones internas del repositorio: ${scan.internalEdges}\n- Referencias sin resolver en el repositorio: ${coverage.unresolved}`,
    bullets(coverage.excluded.map(({ reason, count }) => `Exclusiones por ${code(reason)}: ${count}`), 'El inventario devolvió cero motivos de exclusión.'),
    '## Guía de lectura',
    'Empieza por el punto de entrada y sigue las flechas desde el archivo que declara la referencia hasta su destino. Cada ubicación usa la numeración de líneas del archivo original.',
    bullets(overview.folders.map(folder => `Carpeta ${code(folder)}`), 'El resumen devuelve una lista vacía de carpetas.'),
    bullets(overview.entries.map(({ file, confidence, reason, at: location }) =>
      `Entrada ${confidence === 'confirmed' ? 'confirmada por configuración' : 'inferida'} ${code(file)} · ${code(reason)} en ${at(location.file, location.line)}`),
    'Punto de entrada desconocido con la evidencia disponible.'),
    bullets(overview.technologies.map(({ name, basis, at: location }) =>
      `${code(name)} ${basis === 'declared' ? 'declarado en' : 'observado en una referencia de'} ${at(location.file, location.line)}`),
    'El resumen devuelve una lista vacía de tecnologías.'),
    '## Diagrama de relaciones internas directas',
    `${dependencies.edges.length} relaciones devueltas por la consulta y ${diagram.edges.length} flechas en el diagrama.`,
    `${fence}mermaid\n${diagram.mermaid}\n${fence}`,
    '## Evidencias de las flechas',
    bullets(evidence, 'El diagrama contiene cero relaciones internas directas.'),
    '## Otras referencias del archivo',
    bullets(dependencies.other.map(({ category, name, line }) =>
      `${categories[category]}${name ? ` ${code(name)}` : ''} en ${at(dependencies.file, line)}`),
    'La consulta devuelve cero referencias externas, nativas o pendientes para este archivo.'),
    '## Limitaciones',
    'El análisis estático confirma declaraciones y resoluciones observadas. El uso en ejecución, las llamadas HTTP y la posibilidad de eliminar archivos quedan sin determinar con estas evidencias. Vuelve a escanear si el código cambia.',
    bullets(truncations.map(name => `Respuesta recortada de ${code(name)}. Sus listas son parciales.`), 'Las herramientas no marcaron recortes.'),
    bullets(warnings, 'Las herramientas no emitieron avisos.')
  ].join('\n\n') + '\n'
}
