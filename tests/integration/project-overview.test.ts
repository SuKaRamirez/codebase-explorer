import { access, mkdir, mkdtemp, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { isBuiltin } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { JsonManifestReader } from '../../src/adapters/out/analyzers/json-manifest-reader.ts'
import { TypeScriptSourceAnalyzer } from '../../src/adapters/out/analyzers/typescript-source-analyzer.ts'
import { NodeRepositoryReader } from '../../src/adapters/out/filesystem/node-repository-reader.ts'
import { getProjectOverview } from '../../src/application/use-cases/get-project-overview.ts'
import { scanRepository } from '../../src/application/use-cases/scan-repository.ts'

async function scanFromDisk(root: string) {
  return scanRepository({
    reader: await NodeRepositoryReader.create(root),
    analyzers: [new TypeScriptSourceAnalyzer()],
    manifestReader: new JsonManifestReader(),
    isNativeModule: isBuiltin,
    repository: { id: 'fixture', root: '.' },
    scanId: 'scan-01',
    scannedAt: '2026-12-14T16:00:00Z'
  })
}

describe('Resumen del proyecto desde disco', () => {
  let tempRoot: string
  let root: string

  beforeEach(async () => {
    root = ''
    tempRoot = await realpath(tmpdir())
    root = await mkdtemp(join(tempRoot, 'codebase-overview-'))
  })

  afterEach(async () => {
    if (root && dirname(root) === tempRoot) await rm(root, { recursive: true, force: true })
  })

  it('CP-02, distingue Vue observado de Vue y Express declarados y señala la falta de entrada', async () => {
    await mkdir(join(root, 'src'))
    const manifest = {
      main: 'src/main.js',
      dependencies: { vue: '3.5.47', express: '5.0.0' },
      scripts: { preinstall: 'node marker.cjs', start: 'node marker.cjs' },
      config: { control: 'VALOR_FICTICIO_MANIFIESTO' }
    }
    await writeFile(join(root, 'package.json'), JSON.stringify(manifest, null, 2))
    await writeFile(join(root, 'src', 'main.js'), "// Archivo de arranque\nimport { createApp } from 'vue'\n")
    await writeFile(join(root, 'marker.cjs'), "require('node:fs').writeFileSync(require('node:path').join(__dirname, 'marker.txt'), 'ejecutado')")

    const first = await scanFromDisk(root)
    const overview = getProjectOverview(first)

    expect(overview.folders).toEqual(['src'])
    expect(overview.technologies).toEqual([
      { name: 'express', basis: 'declared', at: { file: 'package.json', line: 5 } },
      { name: 'vue', basis: 'declared', at: { file: 'package.json', line: 4 } },
      { name: 'vue', basis: 'imported', at: { file: 'src/main.js', line: 2 } }
    ])
    expect(overview.entries).toEqual([
      { file: 'src/main.js', confidence: 'confirmed', reason: 'Campo main de package.json', at: { file: 'package.json', line: 2 } }
    ])
    expect(first.scan.files).toContainEqual({ path: 'package.json', kind: 'manifest', status: 'analyzed' })
    expect(first.index.coverage).toMatchObject({ analyzed: 1, failed: 0 })
    await expect(access(join(root, 'marker.txt'))).rejects.toMatchObject({ code: 'ENOENT' })
    expect(JSON.stringify(overview).includes('VALOR_FICTICIO_MANIFIESTO')).toBe(false)

    const { main, ...withoutMain } = manifest
    await writeFile(join(root, 'package.json'), JSON.stringify(withoutMain, null, 2))
    await rename(join(root, main), join(root, 'src', 'vista.js'))
    const second = getProjectOverview(await scanFromDisk(root))

    expect(second.entries).toEqual([])
    expect(second.warnings).toContainEqual({ code: 'ENTRY_UNKNOWN' })
    expect(second.technologies).toContainEqual({ name: 'vue', basis: 'imported', at: { file: 'src/vista.js', line: 2 } })
  })

  it('conserva la entrada convencional y las importaciones tras un manifiesto inválido', async () => {
    await writeFile(join(root, 'package.json'), '{"main":"VALOR_FICTICIO_INVALIDO",}')
    await writeFile(join(root, 'main.ts'), "import '@acme/kit/modulo'; import '@acme/kit/otro'; import 'node:fs'\n")

    const result = await scanFromDisk(root)
    const overview = getProjectOverview(result)

    expect(overview.technologies).toEqual([{ name: '@acme/kit', basis: 'imported', at: { file: 'main.ts', line: 1 } }])
    expect(overview.entries).toEqual([
      { file: 'main.ts', confidence: 'inferred', reason: 'Nombre convencional del archivo', at: { file: 'main.ts', line: 1 } }
    ])
    expect(result.scan.files).toContainEqual({ path: 'package.json', kind: 'manifest', status: 'failed' })
    expect(overview.warnings).toEqual([{ code: 'MANIFEST_INVALID', file: 'package.json' }])
    expect(JSON.stringify(overview).includes('VALOR_FICTICIO_INVALIDO')).toBe(false)
  })

  it('resuelve main respecto al manifiesto y señala un destino fuera de la raíz sin exponerlo', async () => {
    await mkdir(join(root, 'packages', 'app'), { recursive: true })
    await writeFile(join(root, 'packages', 'app', 'package.json'), '{"main":"boot.ts"}')
    await writeFile(join(root, 'packages', 'app', 'boot.ts'), 'export {}')
    await writeFile(join(root, 'package.json'), '{"main":"../CONTROL_EXTERNO.ts"}')

    const overview = getProjectOverview(await scanFromDisk(root))

    expect(overview.folders).toEqual(['packages', 'packages/app'])
    expect(overview.entries).toEqual([{
      file: 'packages/app/boot.ts', confidence: 'confirmed', reason: 'Campo main de package.json',
      at: { file: 'packages/app/package.json', line: 1 }
    }])
    expect(overview.warnings).toEqual([{ code: 'ENTRY_TARGET_UNRESOLVED', file: 'package.json', line: 1 }])
    expect(JSON.stringify(overview).includes('CONTROL_EXTERNO')).toBe(false)
  })
})
