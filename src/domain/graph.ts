import { comparePaths } from './path-order.ts'
import type { SourceKind } from './source-kind.ts'

// Modelo de sesión v0.1. Cada colección pertenece a un único escaneo.
export type Path = string
export interface Repository { id: string; root: Path }
export interface SourceFile {
  path: Path
  kind: SourceKind | 'manifest'
  status: 'analyzed' | 'failed'
}
export interface Location { file: Path; line: number }
export interface Evidence {
  line: number
  column: number
  kind: 'import' | 'reexport' | 'require'
}
export interface Dependency {
  source: Path
  target: Path
  evidence: readonly Evidence[]
}
export interface OtherReference {
  source: Path
  category: 'native' | 'external' | 'unresolved'
  name?: string
  line: number
  column: number
}
export interface Technology {
  name: string
  basis: 'declared' | 'imported'
  at: Location
}
export interface Entry {
  file: Path
  confidence: 'confirmed' | 'inferred'
  reason: string
  at: Location
}
export interface Diagnostic {
  code: string
  file?: Path
  line?: number
  column?: number
  candidates?: readonly Path[]
}
export interface Scan {
  scanId: string
  scannedAt: string
  repository: Repository
  files: readonly SourceFile[]
  dependencies: readonly Dependency[]
  other: readonly OtherReference[]
  technologies: readonly Technology[]
  entries: readonly Entry[]
  diagnostics: readonly Diagnostic[]
  excluded: readonly {reason: string; count: number}[]
}
export type Direction = 'incoming' | 'outgoing' | 'both'
export type FileSelector = { path: Path } | { name: string }

type FileLookup =
  | { status: 'found'; path: Path; analysisStatus: SourceFile['status'] }
  | { status: 'ambiguous'; paths: readonly Path[] }
  | { status: 'not-found' }

const positive = (n: number) => Number.isSafeInteger(n) && n > 0
const byPosition = (a: {line:number;column:number}, b: {line:number;column:number}) =>
  a.line - b.line || a.column - b.column

// Proyección interna para el adaptador MCP. El lector ya filtró las rutas y los secretos.
export function buildIndex(input: Scan) {
  const scan = structuredClone(input)
  const files = new Map(scan.files.map(f => [f.path, f] as const))
  if (files.size !== scan.files.length) throw Error('DUPLICATE_FILE')
  const isCode = (p: Path) => files.has(p) && files.get(p)?.kind !== 'manifest'
  const code = scan.files.filter(f => f.kind !== 'manifest')
  const pathsByName = new Map<string, Path[]>()
  for (const { path } of code) {
    const name = path.slice(path.lastIndexOf('/') + 1)
    const matches = pathsByName.get(name) ?? []
    matches.push(path)
    pathsByName.set(name, matches)
  }

  const incoming = new Map<Path, Dependency[]>()
  const outgoing = new Map<Path, Dependency[]>()
  const pairs = new Set<string>()
  const sites = new Set<string>()
  function checkSite(source: Path, line: number, column: number) {
    const id = JSON.stringify([source,line,column])
    if (!positive(line) || !positive(column) || sites.has(id)) throw Error('INVALID_SITE')
    sites.add(id)
  }
  for (const edge of scan.dependencies) {
    const {source,target,evidence} = edge
    const key = JSON.stringify([source,target])
    if (!isCode(source) || !isCode(target) || !evidence.length || pairs.has(key))
      throw Error('INVALID_EDGE')
    pairs.add(key)
    for (const e of evidence) checkSite(source,e.line,e.column)
    if (!incoming.has(target)) incoming.set(target,[])
    if (!outgoing.has(source)) outgoing.set(source,[])
    incoming.get(target)!.push(edge)
    outgoing.get(source)!.push(edge)
  }
  for (const ref of scan.other) {
    if (!isCode(ref.source)) throw Error('INVALID_SOURCE')
    checkSite(ref.source,ref.line,ref.column)
  }

  function locateFile(selector: FileSelector): FileLookup {
    if ('path' in selector) {
      const file = files.get(selector.path)
      return file && file.kind !== 'manifest'
        ? { status: 'found', path: file.path, analysisStatus: file.status }
        : { status: 'not-found' }
    }

    const paths = pathsByName.get(selector.name)
    if (!paths) return { status: 'not-found' }
    if (paths.length > 1) return { status: 'ambiguous', paths: [...paths] }
    const file = files.get(paths[0])!
    return { status: 'found', path: file.path, analysisStatus: file.status }
  }

  function query(file: Path, direction: Direction = 'both') {
    if (!isCode(file)) throw Error('FILE_NOT_FOUND')
    const selected = new Set([
      ...(direction === 'outgoing' ? [] : incoming.get(file) ?? []),
      ...(direction === 'incoming' ? [] : outgoing.get(file) ?? [])
    ])
    const edges = [...selected].sort((a,b) => comparePaths(a.source,b.source) || comparePaths(a.target,b.target))
      .map(({source,target,evidence}) => ({source,target,
        evidence:[...evidence].sort(byPosition).map(({line,kind}) => ({line,kind}))}))
    const other = scan.other.filter(r => direction !== 'incoming' && r.source === file)
      .sort(byPosition).map(({source,column,...rest}) => rest)
    return {file,edges,other}
  }
  return {query,locateFile,internalEdges:pairs.size,coverage:{
    analyzed:code.filter(f => f.status === 'analyzed').length,
    failed:code.filter(f => f.status === 'failed').length,
    excluded:scan.excluded,
    unresolved:scan.other.filter(r => r.category === 'unresolved').length
  }}
}
