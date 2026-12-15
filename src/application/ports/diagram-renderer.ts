import type { Dependency, Path } from '../../domain/graph.ts'

export interface DiagramRenderer {
  render(file: Path, edges: readonly Pick<Dependency, 'source' | 'target'>[]): string
}
