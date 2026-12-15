import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { isBuiltin } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { JsonManifestReader } from '../../src/adapters/out/analyzers/json-manifest-reader.ts'
import { TypeScriptSourceAnalyzer } from '../../src/adapters/out/analyzers/typescript-source-analyzer.ts'
import { VueSourceAnalyzer } from '../../src/adapters/out/analyzers/vue-source-analyzer.ts'
import { NodeRepositoryReader } from '../../src/adapters/out/filesystem/node-repository-reader.ts'
import { getDependencies } from '../../src/application/use-cases/get-dependencies.ts'
import { scanRepository } from '../../src/application/use-cases/scan-repository.ts'
import { writeReportesFixture } from '../fixtures/reportes.ts'

async function scanFromDisk(root: string) {
  const scripts = new TypeScriptSourceAnalyzer()
  return scanRepository({
    reader: await NodeRepositoryReader.create(root),
    manifestReader: new JsonManifestReader(),
    analyzers: [scripts, new VueSourceAnalyzer(scripts)],
    isNativeModule: isBuiltin,
    repository: { id: 'fixture', root: '.' },
    scanId: 'scan-01',
    scannedAt: '2026-12-14T16:00:00Z'
  })
}

describe('Escaneo de repositorios desde disco', () => {
  let tempRoot: string
  let root: string

  beforeEach(async () => {
    root = ''
    tempRoot = await realpath(tmpdir())
    root = await mkdtemp(join(tempRoot, 'codebase-scan-'))
  })

  afterEach(async () => {
    if (root && dirname(root) === tempRoot) await rm(root, { recursive: true, force: true })
  })

  it('CP-01, consulta Reportes en ambas direcciones y conserva la referencia pendiente', async () => {
    await writeReportesFixture(root)

    const { scan, index } = await scanFromDisk(root)
    const screen = 'src/Reportes.vue'
    const incoming = { source: 'src/main.ts', target: screen, evidence: [{ line: 1, kind: 'import' }] }
    const outgoing = { source: screen, target: 'src/reportes.ts', evidence: [{ line: 2, kind: 'import' }] }

    expect(index.internalEdges).toBe(2)
    expect(index.query(screen, 'incoming').edges).toEqual([incoming])
    expect(index.query(screen, 'outgoing').edges).toEqual([outgoing])
    expect(index.query(screen).edges).toEqual([incoming, outgoing])
    expect(index.query('src/pendiente.ts').other).toEqual([{ category: 'unresolved', name: './faltante', line: 1 }])
    expect(index.coverage).toEqual({ analyzed: 4, failed: 0, excluded: [{ reason: 'sensitive', count: 1 }], unresolved: 1 })
    expect(scan.diagnostics).toEqual([{ code: 'UNRESOLVED', file: 'src/pendiente.ts', line: 1, column: 1 }])
    expect(JSON.stringify(scan).includes('CONTROL_FICTICIO_REPORTES')).toBe(false)
  })

  it('CP-03, distingue módulos internos, nativos, externos y pendientes con evidencia', async () => {
    await mkdir(join(root, 'src', 'feature'), { recursive: true })
    const sources = {
      'src/main.ts': [
        "export { feature } from './feature'",
        "const helper = require('./helper.js')",
        "import fs from 'node:fs'",
        "import express from 'express'",
        "import './ambiguo'",
        "import '@/alias'",
        "require('./' + name)",
        "import http from 'http'",
        "import scoped from '@scope/tools/subpath'"
      ].join('\n'),
      'src/feature/index.ts': 'export const feature = 1',
      'src/helper.js': 'export const helper = 2',
      'src/ambiguo.js': 'export {}',
      'src/ambiguo.ts': 'export {}',
      'src/Panel.vue': "<template><div /></template>\n<script>\nimport './helper.js'\n</script>"
    }
    for (const [file, text] of Object.entries(sources)) await writeFile(join(root, file), text)

    const { scan, index } = await scanFromDisk(root)

    expect(index.internalEdges).toBe(3)
    expect(index.query('src/main.ts').edges).toEqual([
      { source: 'src/main.ts', target: 'src/feature/index.ts', evidence: [{ line: 1, kind: 'reexport' }] },
      { source: 'src/main.ts', target: 'src/helper.js', evidence: [{ line: 2, kind: 'require' }] }
    ])
    expect(index.query('src/Panel.vue').edges).toEqual([
      { source: 'src/Panel.vue', target: 'src/helper.js', evidence: [{ line: 3, kind: 'import' }] }
    ])
    expect(index.query('src/main.ts').other).toEqual([
      { category: 'native', name: 'node:fs', line: 3 },
      { category: 'external', name: 'express', line: 4 },
      { category: 'unresolved', name: './ambiguo', line: 5 },
      { category: 'unresolved', line: 6 },
      { category: 'unresolved', line: 7 },
      { category: 'native', name: 'http', line: 8 },
      { category: 'external', name: '@scope/tools/subpath', line: 9 }
    ])
    expect(scan.diagnostics).toEqual([
      { code: 'AMBIGUOUS_MODULE', file: 'src/main.ts', line: 5, column: 1, candidates: ['src/ambiguo.js', 'src/ambiguo.ts'] },
      { code: 'UNCONFIGURED_ALIAS', file: 'src/main.ts', line: 6, column: 1 },
      { code: 'CALCULATED_SPECIFIER', file: 'src/main.ts', line: 7, column: 1 }
    ])
    expect(index.coverage.unresolved).toBe(3)
  })

  it('agrupa declaraciones repetidas y conserva entradas conocidas de un archivo fallido', async () => {
    await writeFile(join(root, 'main.ts'), "import './malformado'; import './malformado'\n")
    await writeFile(join(root, 'malformado.ts'), 'const x = ;')

    const scanned = await scanFromDisk(root)
    const { scan, index } = scanned

    expect(index.coverage).toMatchObject({ analyzed: 1, failed: 1 })
    expect(index.internalEdges).toBe(1)
    expect(index.query('malformado.ts', 'incoming').edges[0].evidence).toHaveLength(2)
    expect(scan.dependencies[0].evidence.map(evidence => evidence.column)).toEqual([1, 24])
    expect(scan.diagnostics).toEqual([{ code: 'SYNTAX_ERROR', file: 'malformado.ts', line: 1, column: 11 }])
    const warning = { code: 'FILE_INCOMPLETE', file: 'malformado.ts' }
    const knownIncoming = { source: 'main.ts', target: 'malformado.ts',
      evidence: [{ line: 1, kind: 'import' }, { line: 1, kind: 'import' }] }
    expect(getDependencies(scanned, 'malformado.ts')).toMatchObject({
      ok: true, file: 'malformado.ts', edges: [knownIncoming], other: [],
      warnings: expect.arrayContaining([warning]), coverage: { analyzed: 1, failed: 1 }
    })
    expect(getDependencies(scanned, 'malformado.ts', 'incoming')).toMatchObject({ ok: true, edges: [knownIncoming] })
    expect(getDependencies(scanned, 'malformado.ts', 'outgoing')).toMatchObject({
      ok: true, edges: [], other: [], warnings: expect.arrayContaining([warning])
    })
  })

  it('CP-04, ofrece rutas para homónimos y distingue un archivo aislado de uno ausente', async () => {
    for (const folder of ['public', 'admin']) {
      await mkdir(join(root, folder))
      await writeFile(join(root, folder, 'lista.ts'), 'export {}')
    }
    await writeFile(join(root, 'public', 'unico.ts'), 'export {}')
    await writeFile(join(root, 'package.json'), '{}')

    const scanned = await scanFromDisk(root)

    expect(getDependencies(scanned, 'lista.ts')).toMatchObject({
      ok: false, error: { code: 'AMBIGUOUS_FILE', candidates: ['admin/lista.ts', 'public/lista.ts'] }
    })
    expect(getDependencies(scanned, 'public/lista.ts')).toMatchObject({
      ok: true, file: 'public/lista.ts', edges: [], other: [], coverage: { analyzed: 3, failed: 0 }
    })
    expect(getDependencies(scanned, 'unico.ts')).toMatchObject({ ok: true, file: 'public/unico.ts' })
    for (const file of ['falta.ts', 'otra/lista.ts', 'LISTA.ts', 'package.json']) {
      expect(getDependencies(scanned, file)).toMatchObject({ ok: false, error: { code: 'FILE_NOT_FOUND' } })
    }
  })
})
