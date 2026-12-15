import type { createRepositorySession } from '../../../application/use-cases/repository-session.ts'
import { responseListLimit } from '../../../application/response-limits.ts'
import { comparePaths } from '../../../domain/path-order.ts'

type Session = ReturnType<typeof createRepositorySession>
export type SessionToolResult = Awaited<ReturnType<Session['scanRepository']>>
  | ReturnType<Session['getProjectOverview']> | ReturnType<Session['getDependencies']> | ReturnType<Session['generateDiagram']>

export type ToolData = Record<string, unknown> & { ok: boolean }

export function toolError(code: string, message: string): ToolData {
  return { ok: false, error: { code, message } }
}

export function projectResponse(result: SessionToolResult): ToolData {
  if (!result.ok) {
    const { error } = result
    const candidates = 'candidates' in error ? error.candidates : undefined
    return { ok: false, error: { code: error.code, message: error.message, ...(candidates ? { candidates } : {}) } }
  }

  let truncated = false
  function limit<T>(items: readonly T[]): readonly T[] {
    if (items.length <= responseListLimit) return items
    truncated = true
    return items.slice(0, responseListLimit)
  }

  const warnings = [...result.warnings].sort((left, right) => comparePaths(left.file ?? '', right.file ?? '')
    || (left.line ?? 0) - (right.line ?? 0) || (left.column ?? 0) - (right.column ?? 0) || comparePaths(left.code, right.code))
  const common = {
    ok: true as const,
    scanId: result.scanId,
    scannedAt: result.scannedAt,
    coverage: { ...result.coverage, excluded: limit(result.coverage.excluded) },
    warnings: limit(warnings).map(({ code, file, line }) => ({
      code, ...(file === undefined ? {} : { file }), ...(line === undefined ? {} : { line })
    }))
  }

  if ('internalEdges' in result) {
    return { ...common, root: result.root, internalEdges: result.internalEdges, truncated }
  }
  if ('folders' in result) {
    const byLocation = (left: { at: { file: string; line: number } }, right: { at: { file: string; line: number } }) =>
      comparePaths(left.at.file, right.at.file) || left.at.line - right.at.line
    return { ...common, folders: limit(result.folders), technologies: limit([...result.technologies].sort(byLocation)),
      entries: limit([...result.entries].sort(byLocation)), truncated }
  }
  if ('mermaid' in result) {
    return { ...common, file: result.file, mermaid: result.mermaid, edges: result.edges, truncated: truncated || result.truncated }
  }
  const edges = limit(result.edges).map(edge => ({ ...edge, evidence: limit(edge.evidence) }))
  const other = limit(result.other)
  return { ...common, file: result.file, edges, other, truncated }
}
