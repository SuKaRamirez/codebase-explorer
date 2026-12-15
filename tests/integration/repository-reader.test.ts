import { chmod, mkdir, mkdtemp, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, sep } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { NodeRepositoryReader } from '../../src/adapters/out/filesystem/node-repository-reader.ts'

const supportsPosixPermissions = process.platform !== 'win32' && process.getuid?.() !== 0

describe('Lector local de repositorios', () => {
  let tempRoot: string
  let workspace: string
  let root: string

  beforeEach(async () => {
    workspace = ''
    tempRoot = await realpath(tmpdir())
    workspace = await mkdtemp(join(tempRoot, 'codebase-reader-'))
    root = join(workspace, 'repository')
    await mkdir(root)
  })

  afterEach(async () => {
    if (workspace && dirname(workspace) === tempRoot) {
      await rm(workspace, { recursive: true, force: true })
    }
  })

  it('solo inventaría main.ts si la raíz también contiene un .env ficticio', async () => {
    const source = 'export const main = 1\n'
    await writeFile(join(root, 'main.ts'), source)
    await writeFile(join(root, '.env'), 'TOKEN=ficticio\n')

    const reader = await NodeRepositoryReader.create(root)

    expect(await reader.inventory()).toEqual({
      files: ['main.ts'],
      excluded: [{ reason: 'sensitive', count: 1 }],
      diagnostics: []
    })
    expect(await reader.read('main.ts')).toBe(source)
    await expect(reader.read('.env')).rejects.toMatchObject({ code: 'ACCESS_DENIED' })
  })

  it('aplica exclusiones también dentro de subcarpetas y al leer directamente', async () => {
    for (const directory of ['.git', 'node_modules', 'dist', 'build', 'coverage', 'src']) {
      await mkdir(join(root, directory))
      await writeFile(join(root, directory, 'main.ts'), 'export {}\n')
    }
    for (const file of ['.ENV.local', '.npmrc', 'credentials.json', 'id_ed25519', 'private.PEM']) {
      await writeFile(join(root, 'src', file), 'valor ficticio\n')
    }
    await writeFile(join(root, 'package.json'), '{}')

    const reader = await NodeRepositoryReader.create(root)

    expect(await reader.inventory()).toEqual({
      files: ['package.json', 'src/main.ts'],
      excluded: [{ reason: 'ignored', count: 5 }, { reason: 'sensitive', count: 5 }],
      diagnostics: []
    })
    for (const file of ['node_modules/main.ts', 'src/.ENV.local', 'src/credentials.json', 'src/private.PEM']) {
      await expect(reader.read(file)).rejects.toMatchObject({ code: 'ACCESS_DENIED' })
    }
    await expect(NodeRepositoryReader.create(root, 'node_modules')).rejects.toMatchObject({ code: 'ACCESS_DENIED' })
  })

  it('usa identificadores relativos a la subcarpeta seleccionada con separadores /', async () => {
    await mkdir(join(root, 'src', 'módulos'), { recursive: true })
    await writeFile(join(root, 'src', 'módulos', 'principal.ts'), 'export {}\n')
    await writeFile(join(root, 'outside-selection.ts'), 'export {}\n')

    const reader = await NodeRepositoryReader.create(root, 'src')

    expect((await reader.inventory()).files).toEqual(['módulos/principal.ts'])
    expect(await reader.read('módulos/principal.ts')).toBe('export {}\n')
    await expect(reader.read('../outside-selection.ts')).rejects.toMatchObject({ code: 'ACCESS_DENIED' })
  })

  it('ordena rutas de todo el árbol de forma reproducible', async () => {
    await mkdir(join(root, 'src'))
    for (const file of ['Zulu.ts', 'src/Zona.ts', 'alfa.ts', 'src/area.ts']) {
      await writeFile(join(root, file), 'export {}\n')
    }

    const reader = await NodeRepositoryReader.create(root)
    const inventory = await reader.inventory()

    expect(inventory.files).toEqual(['alfa.ts', 'src/area.ts', 'src/Zona.ts', 'Zulu.ts'])
    expect(await reader.inventory()).toEqual(inventory)
  })

  it.skipIf(process.platform === 'win32')('omite nombres que no se pueden representar como rutas UTF-8', async () => {
    const invalid = Buffer.concat([Buffer.from(root + sep), Buffer.from([0xff]), Buffer.from('.ts')])
    await writeFile(invalid, 'export {}\n')
    await writeFile(join(root, '\uFFFD.ts'), 'export {}\n')

    const reader = await NodeRepositoryReader.create(root)

    expect(await reader.inventory()).toEqual({
      files: ['\uFFFD.ts'], excluded: [{ reason: 'unsupported', count: 1 }], diagnostics: []
    })
  })

  it('rechaza rutas absolutas y segmentos de ascenso antes de consultar el disco', async () => {
    const sibling = join(workspace, 'repository-other')
    await mkdir(sibling)
    await writeFile(join(sibling, 'outside.ts'), 'valor externo ficticio\n')

    const reader = await NodeRepositoryReader.create(root)

    for (const path of [join(sibling, 'outside.ts'), '../repository-other/outside.ts',
      'missing/../main.ts', 'C:outside.ts', 'C:/outside.ts', '..\\repository-other\\outside.ts']) {
      await expect(reader.read(path)).rejects.toMatchObject({ code: 'ACCESS_DENIED', message: 'ACCESS_DENIED' })
    }
    await expect(NodeRepositoryReader.create(root, '../repository-other')).rejects.toMatchObject({ code: 'ACCESS_DENIED' })
    if (process.platform === 'win32') {
      await expect(NodeRepositoryReader.create('\\\\localhost\\repo-ficticio')).rejects.toMatchObject({ code: 'ACCESS_DENIED' })
      await expect(reader.read('main.ts:metadata')).rejects.toMatchObject({ code: 'ACCESS_DENIED' })
    }
  })

  it('omite enlaces de directorio y los rechaza también si aparecen después del inventario', async () => {
    const outside = join(workspace, 'outside')
    const nested = join(root, 'src')
    await mkdir(outside)
    await mkdir(nested)
    await writeFile(join(outside, 'main.ts'), 'valor externo ficticio\n')
    await writeFile(join(nested, 'main.ts'), 'export {}\n')

    const reader = await NodeRepositoryReader.create(root)
    const selected = await NodeRepositoryReader.create(root, 'src')
    expect((await reader.inventory()).files).toEqual(['src/main.ts'])

    await rename(nested, join(workspace, 'original'))
    await symlink(outside, nested, process.platform === 'win32' ? 'junction' : 'dir')

    expect(await reader.inventory()).toEqual({
      files: [], excluded: [{ reason: 'symbolic-link', count: 1 }], diagnostics: []
    })
    await expect(reader.read('src/main.ts')).rejects.toMatchObject({ code: 'ACCESS_DENIED' })
    await expect(selected.read('main.ts')).rejects.toMatchObject({ code: 'ACCESS_DENIED' })
    await expect(NodeRepositoryReader.create(root, 'src')).rejects.toMatchObject({ code: 'ACCESS_DENIED' })
    await expect(NodeRepositoryReader.create(nested)).rejects.toMatchObject({ code: 'ACCESS_DENIED' })
  })

  it('omite un enlace de archivo aunque su destino esté autorizado', async ({ skip }) => {
    await writeFile(join(root, 'main.ts'), 'export {}\n')
    try {
      await symlink(join(root, 'main.ts'), join(root, 'linked.ts'), 'file')
    } catch (error) {
      if (process.platform === 'win32' && error instanceof Error && 'code' in error && error.code === 'EPERM') {
        skip(true, 'Windows requiere permiso para crear enlaces simbólicos de archivo')
        return
      }
      throw error
    }

    const reader = await NodeRepositoryReader.create(root)

    expect(await reader.inventory()).toEqual({
      files: ['main.ts'], excluded: [{ reason: 'symbolic-link', count: 1 }], diagnostics: []
    })
    await expect(reader.read('linked.ts')).rejects.toMatchObject({ code: 'ACCESS_DENIED' })
  })

  it('informa errores del lector mediante códigos sin publicar rutas absolutas', async () => {
    const missingRoot = NodeRepositoryReader.create(join(workspace, 'missing'))
    await expect(missingRoot).rejects.toMatchObject({ code: 'ROOT_UNAVAILABLE', message: 'ROOT_UNAVAILABLE' })
    await expect(missingRoot).rejects.not.toHaveProperty('cause')
    const reader = await NodeRepositoryReader.create(root)

    const missingFile = reader.read('missing.ts')
    await expect(missingFile).rejects.toMatchObject({
      code: 'FILE_UNREADABLE', message: 'FILE_UNREADABLE', file: 'missing.ts'
    })
    await expect(missingFile).rejects.not.toHaveProperty('cause')
  })

  it('falla el inventario si la raíz deja de estar disponible', async () => {
    const reader = await NodeRepositoryReader.create(root)
    await rename(root, join(workspace, 'moved'))

    await expect(reader.inventory()).rejects.toMatchObject({ code: 'ROOT_UNAVAILABLE', message: 'ROOT_UNAVAILABLE' })
  })

  it.skipIf(!supportsPosixPermissions)('conserva los archivos válidos si una subcarpeta es inaccesible', async () => {
    const nested = join(root, 'cerrado')
    const listOnly = join(root, 'solo-listado')
    await mkdir(nested)
    await mkdir(listOnly)
    await writeFile(join(nested, 'hidden.ts'), 'export {}\n')
    await writeFile(join(listOnly, 'sin-acceso.ts'), 'export {}\n')
    await writeFile(join(listOnly, '.env'), 'secreto ficticio\n')
    await writeFile(join(root, 'main.ts'), 'export {}\n')

    try {
      await chmod(nested, 0o000)
      await chmod(listOnly, 0o400)
      const reader = await NodeRepositoryReader.create(root)

      expect(await reader.inventory()).toEqual({
        files: ['main.ts'],
        excluded: [{ reason: 'sensitive', count: 1 }],
        diagnostics: [
          { code: 'DIRECTORY_UNREADABLE', file: 'cerrado' },
          { code: 'FILE_UNREADABLE', file: 'solo-listado/sin-acceso.ts' }
        ]
      })
      expect(await reader.read('main.ts')).toBe('export {}\n')
    } finally {
      await chmod(nested, 0o700)
      await chmod(listOnly, 0o700)
    }
  })

  it.skipIf(!supportsPosixPermissions)('reporta un archivo ilegible y permite leer otro del mismo inventario', async () => {
    const unreadable = join(root, 'cerrado.ts')
    await writeFile(unreadable, 'contenido ficticio\n')
    await writeFile(join(root, 'main.ts'), 'export {}\n')
    await chmod(unreadable, 0o000)

    try {
      const reader = await NodeRepositoryReader.create(root)

      expect((await reader.inventory()).files).toEqual(['cerrado.ts', 'main.ts'])
      await expect(reader.read('cerrado.ts')).rejects.toMatchObject({
        code: 'FILE_UNREADABLE', message: 'FILE_UNREADABLE', file: 'cerrado.ts'
      })
      expect(await reader.read('main.ts')).toBe('export {}\n')
    } finally {
      await chmod(unreadable, 0o600)
    }
  })
})
