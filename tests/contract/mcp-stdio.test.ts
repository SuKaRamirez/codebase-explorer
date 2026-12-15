import { access, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { CallToolResultSchema, ErrorCode } from '@modelcontextprotocol/sdk/types.js'
import { AjvJsonSchemaValidator } from '@modelcontextprotocol/sdk/validation/ajv'
import type { JsonSchemaType } from '@modelcontextprotocol/sdk/validation'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import contracts from '../../docs/MCP_SCHEMAS.json' with { type: 'json' }
import { writeReportesFixture } from '../fixtures/reportes.ts'

const entrypoint = fileURLToPath(new URL('../../src/main.ts', import.meta.url))
const names = ['scan_repository', 'get_project_overview', 'get_dependencies', 'generate_diagram']
const definitions = contracts.tools.filter(tool => names.includes(tool.name))
const validator = new AjvJsonSchemaValidator()
const outputSchemas = new Map(definitions.map(tool => [
  tool.name, validator.getValidator<Record<string, unknown>>(tool.outputSchema as unknown as JsonSchemaType)
]))

async function call(client: Client, name: string, args?: Record<string, unknown>) {
  const result = await client.callTool({ name, arguments: args }, CallToolResultSchema, { timeout: 5000 })
  const checked = outputSchemas.get(name)?.(result.structuredContent)
  if (!checked?.valid) throw Error('structuredContent incumple el contrato esperado')
  const data = checked.data
  expect(result.content).toEqual([{ type: 'text', text: JSON.stringify(data) }])
  expect(result.isError).toBe(!data.ok)
  return data
}

describe('Contratos de las herramientas MCP por stdio', () => {
  let tempRoot: string
  let root: string
  let client: Client | undefined
  let stderr: string
  let protocolErrors: Error[]

  beforeEach(async () => {
    root = ''
    client = undefined
    stderr = ''
    protocolErrors = []
    tempRoot = await realpath(tmpdir())
    root = await mkdtemp(join(tempRoot, 'codebase-mcp-'))
  })

  afterEach(async () => {
    try {
      await client?.close()
    } finally {
      if (root && dirname(root) === tempRoot) await rm(root, { recursive: true, force: true })
    }
  })

  async function connect() {
    const transport = new StdioClientTransport({ command: process.execPath, args: [entrypoint, root], cwd: root, stderr: 'pipe' })
    transport.stderr?.on('data', chunk => { stderr += chunk.toString() })
    client = new Client({ name: 'prueba-contractual', version: '0.1.0' })
    client.onerror = error => protocolErrors.push(error)
    await client.connect(transport, { timeout: 5000 })
    expect((await client.listTools()).tools).toEqual(definitions)
    return client
  }

  it('publica cuatro herramientas y consulta una sola versión de Reportes', async () => {
    await writeReportesFixture(root)
    await writeFile(join(root, 'package.json'), JSON.stringify({ main: 'src/main.ts',
      dependencies: { vue: '3.5.47' }, scripts: { preinstall: 'node marcador.cjs', start: 'node marcador.cjs' },
      config: { control: 'CONTROL_FICTICIO_MCP' }
    }, null, 2))
    await writeFile(join(root, 'marcador.cjs'), "require('node:fs').writeFileSync('marca.txt', 'ejecutado')")
    const connected = await connect()
    const { tools } = await connected.listTools()
    expect(tools.map(({ name, annotations }) => ({ name, annotations }))).toEqual([
      { name: 'scan_repository', annotations: { readOnlyHint: false, openWorldHint: false } },
      { name: 'get_project_overview', annotations: { readOnlyHint: true, openWorldHint: false } },
      { name: 'get_dependencies', annotations: { readOnlyHint: true, openWorldHint: false } },
      { name: 'generate_diagram', annotations: { readOnlyHint: true, openWorldHint: false } }
    ])

    const scan = await call(connected, 'scan_repository')
    expect(scan).toMatchObject({ ok: true, root: '.', internalEdges: 2, truncated: false,
      coverage: { analyzed: 4, failed: 0, unresolved: 1, excluded: [{ reason: 'sensitive', count: 1 }] },
      warnings: [{ code: 'UNRESOLVED', file: 'src/pendiente.ts', line: 1 }]
    })
    const overview = await call(connected, 'get_project_overview', { scanId: scan.scanId })
    expect(overview).toMatchObject({ ok: true, scanId: scan.scanId, scannedAt: scan.scannedAt, folders: ['src'],
      technologies: [{ name: 'vue', basis: 'declared', at: { file: 'package.json', line: 4 } }],
      entries: [{ file: 'src/main.ts', confidence: 'confirmed', at: { file: 'package.json', line: 2 } }]
    })
    const deps = await call(connected, 'get_dependencies', { scanId: scan.scanId, file: 'Reportes.vue' })
    expect(deps).toMatchObject({ ok: true, scanId: scan.scanId, scannedAt: scan.scannedAt, file: 'src/Reportes.vue',
      edges: [
        { source: 'src/main.ts', target: 'src/Reportes.vue', evidence: [{ line: 1, kind: 'import' }] },
        { source: 'src/Reportes.vue', target: 'src/reportes.ts', evidence: [{ line: 2, kind: 'import' }] }
      ]
    })
    const diagram = await call(connected, 'generate_diagram', { scanId: scan.scanId, file: 'Reportes.vue' })
    expect(diagram).toMatchObject({ ok: true, scanId: scan.scanId, scannedAt: scan.scannedAt,
      file: deps.file, edges: deps.edges, coverage: deps.coverage, truncated: false })

    const visible = JSON.stringify([scan, overview, deps]) + stderr
    expect(visible.includes('CONTROL_FICTICIO_MCP') || visible.includes('CONTROL_FICTICIO_REPORTES')).toBe(false)
    await expect(access(join(root, 'marca.txt'))).rejects.toMatchObject({ code: 'ENOENT' })
    expect(protocolErrors).toEqual([])
  }, 12000)

  it('distingue errores de argumentos, permisos, vigencia y protocolo', async () => {
    await writeReportesFixture(root)
    for (const folder of ['admin', 'public']) {
      await mkdir(join(root, folder))
      await writeFile(join(root, folder, 'lista.ts'), 'export {}')
    }
    await writeFile(join(root, 'src', 'roto.ts'), 'const x = ;')
    await writeFile(join(root, 'src', 'consume.ts'), "import './roto'\n")
    const connected = await connect()
    const deny = async (name: string, args: Record<string, unknown>, code: string) => {
      expect(await call(connected, name, args)).toMatchObject({ ok: false, error: { code } })
    }

    await deny('scan_repository', { campoExtra: 'CONTROL_FICTICIO' }, 'INVALID_ARGUMENT')
    await deny('get_project_overview', {}, 'INVALID_ARGUMENT')
    await deny('get_dependencies', { file: 'Reportes.vue', scanId: 'anterior', direction: 'hacia_arriba' }, 'INVALID_ARGUMENT')
    await deny('scan_repository', { path: '../fuera' }, 'ACCESS_DENIED')

    const first = await call(connected, 'scan_repository')
    await deny('scan_repository', { path: 'inexistente' }, 'ROOT_UNAVAILABLE')
    await deny('get_dependencies', { scanId: first.scanId, file: '/CONTROL_EXTERNO' }, 'ACCESS_DENIED')
    await deny('get_dependencies', { scanId: first.scanId, file: 'inexistente.ts' }, 'FILE_NOT_FOUND')
    expect(await call(connected, 'get_dependencies', { scanId: first.scanId, file: 'lista.ts' })).toMatchObject({
      ok: false, error: { code: 'AMBIGUOUS_FILE', candidates: ['admin/lista.ts', 'public/lista.ts'] }
    })
    expect(await call(connected, 'get_dependencies', { scanId: first.scanId, file: 'roto.ts' })).toMatchObject({
      ok: true, edges: [{ source: 'src/consume.ts', target: 'src/roto.ts' }], warnings: expect.arrayContaining([
        { code: 'FILE_INCOMPLETE', file: 'src/roto.ts' }, { code: 'SYNTAX_ERROR', file: 'src/roto.ts', line: 1 }
      ])
    })
    expect(await call(connected, 'get_project_overview', { scanId: first.scanId })).toMatchObject({ ok: true })
    const second = await call(connected, 'scan_repository', { path: 'src' })
    expect(second).toMatchObject({ ok: true, root: 'src' })
    await deny('get_dependencies', { scanId: first.scanId, file: 'Reportes.vue' }, 'SCAN_EXPIRED')
    await deny('generate_diagram', { scanId: first.scanId, file: 'Reportes.vue' }, 'SCAN_EXPIRED')

    await expect(connected.callTool({ name: 'herramienta_desconocida' })).rejects.toMatchObject({ code: ErrorCode.InvalidParams })
    expect(protocolErrors).toEqual([])
  }, 12000)

  it('recorta las listas y evidencia sin cambiar los recuentos globales', async () => {
    const imports = Array.from({ length: 103 }, (_, line) => `import './faltante-${line}'\nimport './destino'`).join('\n')
    await writeFile(join(root, 'origen.ts'), imports)
    await writeFile(join(root, 'destino.ts'), 'export {}')
    const connected = await connect()

    const scan = await call(connected, 'scan_repository')
    expect(scan).toMatchObject({ ok: true, truncated: true, internalEdges: 1,
      coverage: { analyzed: 2, unresolved: 103 } })
    expect(scan.warnings).toHaveLength(100)
    const deps = await call(connected, 'get_dependencies', { scanId: scan.scanId, file: 'origen.ts', direction: 'outgoing' })
    expect(deps).toMatchObject({ ok: true, truncated: true, coverage: { unresolved: 103 } })
    expect(deps.other).toHaveLength(100)
    expect(deps.edges).toEqual([{ source: 'origen.ts', target: 'destino.ts', evidence: Array.from({ length: 100 },
      (_, index) => ({ kind: 'import', line: (index + 1) * 2 })) }])
  }, 12000)

  it('agrupa evidencias en una flecha, mantiene la dirección y muestra un nodo aislado', async () => {
    await writeReportesFixture(root)
    await writeFile(join(root, 'src', 'Reportes.vue'),
      '<script setup lang="ts">\nimport { listar } from \'./reportes\'\nimport \'./reportes\'\n</script>')
    const destination = 'src/archivo [x] & #10;.ts'
    await writeFile(join(root, destination), 'export {}')
    await writeFile(join(root, 'src', 'especial.ts'), `import ${JSON.stringify('./' + destination.slice(4))}`)
    const connected = await connect()
    const scan = await call(connected, 'scan_repository')

    const diagram = await call(connected, 'generate_diagram', { scanId: scan.scanId, file: 'Reportes.vue' })
    expect(diagram).toMatchObject({ ok: true, scanId: scan.scanId, file: 'src/Reportes.vue', truncated: false,
      edges: [
        { source: 'src/main.ts', target: 'src/Reportes.vue', evidence: [{ line: 1, kind: 'import' }] },
        { source: 'src/Reportes.vue', target: 'src/reportes.ts', evidence: [{ line: 2, kind: 'import' }, { line: 3, kind: 'import' }] }
      ],
      mermaid: ['flowchart TD', '  n0["src/Reportes.vue"]', '  n1["src/main.ts"]', '  n2["src/reportes.ts"]',
        '  n1 --> n0', '  n0 --> n2'].join('\n')
    })
    const incoming = await call(connected, 'generate_diagram', { scanId: scan.scanId, file: 'Reportes.vue', direction: 'incoming' })
    expect(incoming.mermaid).toBe('flowchart TD\n  n0["src/Reportes.vue"]\n  n1["src/main.ts"]\n  n1 --> n0')
    const isolated = await call(connected, 'generate_diagram', { scanId: scan.scanId, file: 'pendiente.ts' })
    expect(isolated).toMatchObject({ edges: [], mermaid: 'flowchart TD\n  n0["src/pendiente.ts"]' })
    const special = await call(connected, 'generate_diagram', { scanId: scan.scanId, file: 'especial.ts' })
    expect(special).toMatchObject({ ok: true, edges: [{ target: destination }],
      mermaid: 'flowchart TD\n  n0["src/especial.ts"]\n  n1["src/archivo #91;x#93; #38; #35;10#59;.ts"]\n  n0 --> n1'
    })
  }, 12000)

  it('dibuja solo las primeras 50 relaciones y conserva hasta 100 evidencias por flecha', async () => {
    const targets = Array.from({ length: 53 }, (_, index) => `destino-${String(index).padStart(2, '0')}`)
    for (const file of targets) await writeFile(join(root, `${file}.ts`), 'export {}')
    const imports = [...targets].reverse().map(file => `import './${file}'`)
    imports.push(...Array.from({ length: 101 }, () => "import './destino-00'"))
    await writeFile(join(root, 'origen.ts'), imports.join('\n'))
    const connected = await connect()
    const scan = await call(connected, 'scan_repository')

    expect(scan).toMatchObject({ internalEdges: 53 })
    const deps = await call(connected, 'get_dependencies', { scanId: scan.scanId, file: 'origen.ts' })
    const diagram = await call(connected, 'generate_diagram', { scanId: scan.scanId, file: 'origen.ts' })
    const edges = deps.edges as { target: string; evidence: unknown[] }[]
    const drawn = diagram.mermaid as string
    expect(diagram).toMatchObject({ ok: true, truncated: true, edges: edges.slice(0, 50), coverage: { analyzed: 54 } })
    expect(edges[0].evidence).toHaveLength(100)
    expect(drawn.split('\n').filter(line => line.includes(' --> '))).toHaveLength(50)
    expect(drawn).toContain('destino-49.ts')
    expect(drawn).not.toContain('destino-50.ts')

    const single = await call(connected, 'generate_diagram', { scanId: scan.scanId, file: 'destino-00.ts', direction: 'incoming' })
    expect(single).toMatchObject({ ok: true, truncated: true, edges: [edges[0]] })
    expect((single.mermaid as string).split('\n').filter(line => line.includes(' --> '))).toHaveLength(1)
  }, 12000)
})
