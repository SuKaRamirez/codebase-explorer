import { buildIndex, type Diagnostic, type Evidence, type OtherReference, type Scan, type SourceFile } from '../../domain/graph.ts'
import { createModuleResolver } from '../../domain/module-resolution.ts'
import { comparePaths } from '../../domain/path-order.ts'
import { summarizeProject, type LocatedManifest } from '../../domain/project-summary.ts'
import { sourceKindFor } from '../../domain/source-kind.ts'
import type { ManifestReader } from '../ports/manifest-reader.ts'
import { RepositoryReaderError, type RepositoryReader } from '../ports/repository-reader.ts'
import type { ScanSnapshot } from '../ports/snapshot-store.ts'
import type { SourceAnalyzer } from '../ports/source-analyzer.ts'

export interface ScanRepositoryInput extends Pick<Scan, 'scanId' | 'scannedAt' | 'repository'> {
  reader: RepositoryReader
  manifestReader: ManifestReader
  analyzers: readonly SourceAnalyzer[]
  isNativeModule: (name: string) => boolean
}

async function readForScan(reader: RepositoryReader, file: string, diagnostics: Diagnostic[]): Promise<string | undefined> {
  try {
    return await reader.read(file)
  } catch (error) {
    const code = error instanceof RepositoryReaderError ? error.code : 'FILE_UNREADABLE'
    if (code === 'ROOT_UNAVAILABLE') throw error
    diagnostics.push({ code, file })
  }
}

export async function scanRepository(input: ScanRepositoryInput): Promise<ScanSnapshot> {
  const { reader, manifestReader, analyzers, isNativeModule, repository, scanId, scannedAt } = input
  const inventory = await reader.inventory()
  const files: SourceFile[] = []
  for (const path of [...inventory.files].sort(comparePaths)) {
    const kind = path.split('/').at(-1) === 'package.json' ? 'manifest' : sourceKindFor(path)
    if (kind) files.push({ path, kind, status: 'failed' })
  }

  const resolveModule = createModuleResolver(inventory.files, isNativeModule)
  const dependencies = new Map<string, { source: string; target: string; evidence: Evidence[] }>()
  const other: OtherReference[] = []
  const manifests: LocatedManifest[] = []
  const diagnostics: Diagnostic[] = [...inventory.diagnostics]

  for (const file of files) {
    const source = file.path
    if (file.kind === 'manifest') {
      const text = await readForScan(reader, source, diagnostics)
      if (text === undefined) continue
      const analysis = manifestReader.parse(text)
      file.status = analysis.status
      if (analysis.status === 'analyzed') {
        manifests.push({ file: source, dependencies: analysis.dependencies, main: analysis.main })
      } else {
        diagnostics.push({ code: 'MANIFEST_INVALID', file: source })
      }
      continue
    }

    const analyzer = analyzers.find(candidate => candidate.supports(source))
    if (!analyzer) {
      diagnostics.push({ code: 'ANALYZER_UNAVAILABLE', file: source })
      continue
    }

    const text = await readForScan(reader, source, diagnostics)
    if (text === undefined) continue
    const analysis = analyzer.analyze(source, text)
    if (analysis.status === 'unsupported') {
      diagnostics.push({ code: 'ANALYZER_UNAVAILABLE', file: source })
      continue
    }
    file.status = analysis.status
    diagnostics.push(...analysis.diagnostics.map(diagnostic => ({ ...diagnostic, file: source })))

    for (const { specifier, ...evidence } of analysis.references) {
      const resolution = resolveModule(source, specifier)
      if (resolution.category === 'internal') {
        const { target } = resolution
        const key = JSON.stringify([source, target])
        const dependency = dependencies.get(key) ?? { source, target, evidence: [] }
        dependency.evidence.push(evidence)
        dependencies.set(key, dependency)
        continue
      }

      const { category, name } = resolution
      const { line, column } = evidence
      other.push({ source, category, line, column, ...(name === undefined ? {} : { name }) })
      if (resolution.category === 'unresolved') {
        diagnostics.push({ code: resolution.code, file: source, line, column,
          ...(resolution.candidates ? { candidates: resolution.candidates } : {}) })
      }
    }
  }

  const summary = summarizeProject(files, manifests, other, resolveModule)
  diagnostics.push(...summary.diagnostics)
  const distinctDiagnostics = new Map(diagnostics.map(item => [
    JSON.stringify([item.code, item.file, item.line, item.column, item.candidates]), item
  ]))
  const scan: Scan = {
    scanId, scannedAt, repository, files, dependencies: [...dependencies.values()], other,
    diagnostics: [...distinctDiagnostics.values()], excluded: inventory.excluded,
    technologies: summary.technologies, entries: summary.entries
  }
  return { scan, index: buildIndex(scan) }
}
