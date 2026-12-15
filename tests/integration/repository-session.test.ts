import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { isBuiltin } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { JsonManifestReader } from '../../src/adapters/out/analyzers/json-manifest-reader.ts'
import { TypeScriptSourceAnalyzer } from '../../src/adapters/out/analyzers/typescript-source-analyzer.ts'
import { VueSourceAnalyzer } from '../../src/adapters/out/analyzers/vue-source-analyzer.ts'
import { NodeRepositoryReader } from '../../src/adapters/out/filesystem/node-repository-reader.ts'
import { MemorySnapshotStore } from '../../src/adapters/out/memory/memory-snapshot-store.ts'
import { MermaidDiagramRenderer } from '../../src/adapters/out/mermaid/mermaid-diagram-renderer.ts'
import { RepositoryReaderError, type RepositoryReader } from '../../src/application/ports/repository-reader.ts'
import { createRepositorySession } from '../../src/application/use-cases/repository-session.ts'
import { writeReportesFixture } from '../fixtures/reportes.ts'

const screen = 'src/Reportes.vue'

function testSession(openReader: (path: string) => Promise<RepositoryReader>) {
  const scripts = new TypeScriptSourceAnalyzer()
  return createRepositorySession({
    store: new MemorySnapshotStore(),
    diagramRenderer: new MermaidDiagramRenderer(),
    openReader,
    manifestReader: new JsonManifestReader(),
    analyzers: [scripts, new VueSourceAnalyzer(scripts)],
    isNativeModule: isBuiltin,
    repositoryId: 'reportes',
    now: () => new Date('2026-12-14T16:00:00Z')
  })
}

describe('Vigencia del índice de sesión', () => {
  let tempRoot: string
  let root: string

  beforeEach(async () => {
    root = ''
    tempRoot = await realpath(tmpdir())
    root = await mkdtemp(join(tempRoot, 'codebase-session-'))
    await writeReportesFixture(root)
  })

  afterEach(async () => {
    if (root && dirname(root) === tempRoot) await rm(root, { recursive: true, force: true })
  })

  it('CP-07, reproduce relaciones, sustituye el índice y caduca los identificadores incluso tras reiniciar', async () => {
    const openReader = (path: string) => NodeRepositoryReader.create(root, path)
    const session = testSession(openReader)
    const first = await session.scanRepository()
    if (!first.ok) throw Error(first.error.code)
    const firstQuery = session.getDependencies(first.scanId, screen)
    expect(first).toMatchObject({ root: '.', internalEdges: 2, coverage: { analyzed: 4 } })

    const second = await session.scanRepository()
    if (!second.ok) throw Error(second.error.code)
    expect(second.scanId).not.toBe(first.scanId)
    expect(session.getDependencies(second.scanId, screen)).toEqual({ ...firstQuery, scanId: second.scanId })
    expect(session.getDependencies(first.scanId, screen)).toMatchObject({ ok: false, error: { code: 'SCAN_EXPIRED' } })
    expect(session.getProjectOverview(first.scanId)).toMatchObject({ ok: false, error: { code: 'SCAN_EXPIRED' } })

    await writeFile(join(root, 'src', 'main.ts'), 'export {}\n')
    const third = await session.scanRepository()
    if (!third.ok) throw Error(third.error.code)
    expect(third.internalEdges).toBe(1)
    expect(session.getDependencies(third.scanId, screen)).toMatchObject({
      ok: true, scanId: third.scanId, edges: [
        { source: screen, target: 'src/reportes.ts', evidence: [{ line: 2, kind: 'import' }] }
      ]
    })
    expect(session.getDependencies(second.scanId, screen)).toMatchObject({ ok: false, error: { code: 'SCAN_EXPIRED' } })

    const restarted = testSession(openReader)
    expect(restarted.getProjectOverview(third.scanId)).toMatchObject({ ok: false, error: { code: 'SCAN_EXPIRED' } })
    const afterRestart = await restarted.scanRepository()
    if (!afterRestart.ok) throw Error(afterRestart.error.code)
    expect(afterRestart.scanId).not.toBe(third.scanId)
    expect(restarted.getDependencies(third.scanId, screen)).toMatchObject({ ok: false, error: { code: 'SCAN_EXPIRED' } })
  })

  it('permite consultar el índice mientras se prepara otro y rechaza un segundo escaneo activo', async () => {
    let hold: Promise<void> | undefined
    const openReader = vi.fn(async (path: string) => {
      await hold
      return NodeRepositoryReader.create(root, path)
    })
    const session = testSession(openReader)
    const first = await session.scanRepository()
    if (!first.ok) throw Error(first.error.code)

    await writeFile(join(root, 'src', 'main.ts'), 'export {}\n')
    let release: () => void = () => {}
    hold = new Promise<void>(resolve => { release = resolve })
    const pending = session.scanRepository()
    try {
      expect(session.getDependencies(first.scanId, screen)).toMatchObject({ ok: true, scanId: first.scanId })
      expect(session.getProjectOverview(first.scanId)).toMatchObject({ ok: true, scanId: first.scanId })
      await expect(session.scanRepository()).resolves.toMatchObject({ ok: false, error: { code: 'SCAN_BUSY' } })
      expect(openReader).toHaveBeenCalledTimes(2)
    } finally {
      release()
      await pending
    }

    const next = await pending
    if (!next.ok) throw Error(next.error.code)
    expect(next.internalEdges).toBe(1)
    expect(session.getProjectOverview(first.scanId)).toMatchObject({ ok: false, error: { code: 'SCAN_EXPIRED' } })
  })

  it('conserva la versión previa si la raíz falla y publica un escaneo parcial en el siguiente intento', async () => {
    const session = testSession(path => NodeRepositoryReader.create(root, path))
    const first = await session.scanRepository()
    if (!first.ok) throw Error(first.error.code)
    const previous = session.getDependencies(first.scanId, screen)

    await expect(session.scanRepository('inexistente')).resolves.toMatchObject({
      ok: false, error: { code: 'ROOT_UNAVAILABLE' }
    })
    expect(session.getDependencies(first.scanId, screen)).toEqual(previous)

    await writeFile(join(root, 'src', 'malformado.ts'), 'const x = ;')
    const next = await session.scanRepository()
    if (!next.ok) throw Error(next.error.code)
    expect(next).toMatchObject({ internalEdges: 2, coverage: { analyzed: 4, failed: 1 } })
    expect(session.getDependencies(first.scanId, screen)).toMatchObject({ ok: false, error: { code: 'SCAN_EXPIRED' } })
    expect(session.getDependencies(next.scanId, 'malformado.ts')).toMatchObject({
      ok: true, warnings: expect.arrayContaining([{ code: 'FILE_INCOMPLETE', file: 'src/malformado.ts' }])
    })
  })

  it('conserva la versión previa si la raíz falla después de empezar a leer', async () => {
    let unavailable = false
    const read = vi.fn(async (reader: RepositoryReader, file: string) => {
      if (unavailable && file === screen) throw new RepositoryReaderError('ROOT_UNAVAILABLE')
      return reader.read(file)
    })
    const session = testSession(async path => {
      const reader = await NodeRepositoryReader.create(root, path)
      return { inventory: () => reader.inventory(), read: file => read(reader, file) }
    })
    const first = await session.scanRepository()
    if (!first.ok) throw Error(first.error.code)
    const previous = session.getDependencies(first.scanId, screen)

    read.mockClear()
    unavailable = true
    await expect(session.scanRepository()).resolves.toMatchObject({ ok: false, error: { code: 'ROOT_UNAVAILABLE' } })
    expect(read).toHaveBeenNthCalledWith(1, expect.anything(), 'src/main.ts')
    expect(read).toHaveBeenLastCalledWith(expect.anything(), screen)
    expect(session.getDependencies(first.scanId, screen)).toEqual(previous)
  })

  it('aísla el índice de cambios hechos sobre los datos devueltos al cliente', async () => {
    const session = testSession(path => NodeRepositoryReader.create(root, path))
    const result = await session.scanRepository()
    if (!result.ok) throw Error(result.error.code)
    const overview = session.getProjectOverview(result.scanId)
    if (!overview.ok) throw Error(overview.error.code)

    result.coverage.excluded[0].count = 999
    overview.entries[0].at.line = 999

    expect(session.getProjectOverview(result.scanId)).toMatchObject({
      ok: true, coverage: { excluded: [{ reason: 'sensitive', count: 1 }] }, entries: [{ at: { line: 1 } }]
    })
  })

  it('publica el alcance de una subcarpeta con rutas relativas al nuevo origen', async () => {
    const session = testSession(path => NodeRepositoryReader.create(root, path))
    const result = await session.scanRepository('src')
    if (!result.ok) throw Error(result.error.code)

    expect(result).toMatchObject({ root: 'src', coverage: { analyzed: 4, excluded: [] } })
    expect(session.getDependencies(result.scanId, 'Reportes.vue')).toMatchObject({
      ok: true, file: 'Reportes.vue', edges: [{ source: 'main.ts', target: 'Reportes.vue' },
        { source: 'Reportes.vue', target: 'reportes.ts' }]
    })
    expect(session.getDependencies(result.scanId, screen)).toMatchObject({ ok: false, error: { code: 'FILE_NOT_FOUND' } })
  })
})
