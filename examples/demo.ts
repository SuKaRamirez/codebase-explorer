import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { isBuiltin } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { JsonManifestReader } from '../src/adapters/out/analyzers/json-manifest-reader.ts'
import { TypeScriptSourceAnalyzer } from '../src/adapters/out/analyzers/typescript-source-analyzer.ts'
import { VueSourceAnalyzer } from '../src/adapters/out/analyzers/vue-source-analyzer.ts'
import { NodeRepositoryReader } from '../src/adapters/out/filesystem/node-repository-reader.ts'
import { MemorySnapshotStore } from '../src/adapters/out/memory/memory-snapshot-store.ts'
import { MermaidDiagramRenderer } from '../src/adapters/out/mermaid/mermaid-diagram-renderer.ts'
import { createRepositorySession } from '../src/application/use-cases/repository-session.ts'
import { writeReportesFixture } from '../tests/fixtures/reportes.ts'
import { screen } from '../tests/fixtures/scan.ts'

const tempRoot = await realpath(tmpdir())
const project = await mkdtemp(join(tempRoot, 'codebase-explorer-demo-'))
try {
  await writeReportesFixture(project)
  const scripts = new TypeScriptSourceAnalyzer()
  const session = createRepositorySession({
    store: new MemorySnapshotStore(),
    diagramRenderer: new MermaidDiagramRenderer(),
    openReader: path => NodeRepositoryReader.create(project, path),
    manifestReader: new JsonManifestReader(),
    analyzers: [scripts, new VueSourceAnalyzer(scripts)],
    isNativeModule: isBuiltin,
    repositoryId: 'demo'
  })

  const scanned = await session.scanRepository()
  const result = scanned.ok ? session.getDependencies(scanned.scanId, process.argv[2] ?? screen) : scanned
  if (result.ok) {
    console.log('Proyecto de ejemplo ·', result.file)
    for (const edge of result.edges) {
      console.log(edge.source, '→', edge.target, '· línea', edge.evidence.map(e => e.line).join(', '))
    }
    if (result.warnings.some(warning => warning.code === 'FILE_INCOMPLETE' && warning.file === result.file)) {
      console.log('FILE_INCOMPLETE · El análisis del archivo quedó incompleto.')
    }
    console.log('Referencias pendientes en el proyecto:', result.coverage.unresolved)
    const overview = session.getProjectOverview(result.scanId)
    if (overview.ok) {
      for (const entry of overview.entries) {
        console.log('Entrada candidata ·', entry.file, '·', entry.confidence === 'confirmed' ? 'declarada' : 'inferida',
          `· ${entry.at.file}, línea ${entry.at.line}`)
      }
    }
  } else {
    console.error(result.error.code, '·', result.error.message)
    if ('candidates' in result.error) {
      for (const candidate of result.error.candidates ?? []) console.error(candidate)
    }
    process.exitCode = 1
  }
} finally {
  if (dirname(await realpath(project)) === tempRoot) await rm(project, { recursive: true, force: true })
}
