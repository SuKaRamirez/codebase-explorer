import type { Direction } from '../../domain/graph.ts'
import type { DiagramRenderer } from '../ports/diagram-renderer.ts'
import type { ScanSnapshot } from '../ports/snapshot-store.ts'
import { diagramEdgeLimit, responseListLimit } from '../response-limits.ts'
import { getDependencies } from './get-dependencies.ts'

export function generateDiagram(snapshot: ScanSnapshot, renderer: DiagramRenderer, file: string, direction?: Direction) {
  const result = getDependencies(snapshot, file, direction)
  if (!result.ok) return result

  const selected = result.edges.slice(0, diagramEdgeLimit)
  const truncated = result.edges.length > selected.length || selected.some(edge => edge.evidence.length > responseListLimit)
  const edges = selected.map(edge => ({ ...edge, evidence: edge.evidence.slice(0, responseListLimit) }))
  return {
    ok: true as const,
    scanId: result.scanId,
    scannedAt: result.scannedAt,
    coverage: result.coverage,
    warnings: result.warnings,
    file: result.file,
    edges,
    mermaid: renderer.render(result.file, edges),
    truncated
  }
}
