import type { DiagramRenderer } from '../../../application/ports/diagram-renderer.ts'
import type { Dependency, Path } from '../../../domain/graph.ts'
import { comparePaths } from '../../../domain/path-order.ts'

function escapeLabel(path: Path): string {
  return path.replace(/[^\p{L}\p{M}\p{N} ._/-]/gu, character => `#${character.codePointAt(0)};`)
}

export class MermaidDiagramRenderer implements DiagramRenderer {
  render(file: Path, edges: readonly Pick<Dependency, 'source' | 'target'>[]): string {
    const neighbors = new Set(edges.flatMap(edge => [edge.source, edge.target]))
    neighbors.delete(file)
    const nodes = [file, ...[...neighbors].sort(comparePaths)]
    const ids = new Map(nodes.map((path, index) => [path, `n${index}`]))

    return [
      'flowchart TD',
      ...nodes.map(path => `  ${ids.get(path)}["${escapeLabel(path)}"]`),
      ...edges.map(({ source, target }) => `  ${ids.get(source)} --> ${ids.get(target)}`)
    ].join('\n')
  }
}
