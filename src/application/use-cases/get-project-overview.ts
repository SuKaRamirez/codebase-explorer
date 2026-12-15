import type { Scan, buildIndex } from '../../domain/graph.ts'
import { comparePaths } from '../../domain/path-order.ts'

interface ProjectOverviewInput {
  scan: Scan
  index: Pick<ReturnType<typeof buildIndex>, 'coverage'>
}

export function getProjectOverview({ scan, index }: ProjectOverviewInput) {
  const folders = new Set<string>()
  for (const { path } of scan.files) {
    let separator = path.indexOf('/')
    while (separator !== -1) {
      folders.add(path.slice(0, separator))
      separator = path.indexOf('/', separator + 1)
    }
  }

  return {
    scanId: scan.scanId,
    scannedAt: scan.scannedAt,
    coverage: index.coverage,
    folders: [...folders].sort(comparePaths),
    technologies: scan.technologies,
    entries: scan.entries,
    warnings: scan.diagnostics
  }
}
