import { lstat, mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { inspect } from 'node:util'
import { expect, it, vi } from 'vitest'
import { NodeRepositoryReader } from '../../src/adapters/out/filesystem/node-repository-reader.ts'
import { RepositoryReaderError } from '../../src/application/ports/repository-reader.ts'
import { reportesSources } from '../fixtures/reportes.ts'
import { fingerprintTree } from '../fixtures/fingerprint-tree.ts'

it('lee Reportes sin cambiar archivos, ejecutar scripts ni exponer valores excluidos', async () => {
  const tempRoot = await realpath(tmpdir())
  const workspace = await mkdtemp(join(tempRoot, 'codebase-reader-integrity-'))
  const root = join(workspace, 'repository')
  const outside = join(workspace, 'outside')
  const marker = 'lector-ejecutado.txt'
  const secret = 'VALOR_FICTICIO_ENV_T06'
  const external = 'VALOR_FICTICIO_EXTERNO_T06'
  const files = {
    ...reportesSources,
    'package.json': JSON.stringify({
      private: true,
      scripts: { start: 'node script-marcador.cjs', preinstall: 'node script-marcador.cjs' }
    }),
    'script-marcador.cjs': [
      "const { writeFileSync } = require('node:fs')",
      "const { join } = require('node:path')",
      `writeFileSync(join(__dirname, '${marker}'), 'ejecutado')`,
      ''
    ].join('\n')
  }

  try {
    await mkdir(join(root, 'src'), { recursive: true })
    await mkdir(outside)
    for (const [path, content] of Object.entries(files)) {
      await writeFile(join(root, path), content)
    }
    await writeFile(join(root, '.env'), `TOKEN=${secret}\n`)
    await writeFile(join(outside, 'externo.ts'), `export const control = '${external}'\n`)
    await symlink(outside, join(root, 'externo'), process.platform === 'win32' ? 'junction' : 'dir')

    // Usa el árbol físico, incluso las entradas que el lector debe omitir.
    const before = await fingerprintTree(workspace)
    const monitoredOutput: string[] = []
    const capture = (chunk: string | Uint8Array) => {
      monitoredOutput.push(typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8'))
      return true
    }
    const stdout = vi.spyOn(process.stdout, 'write').mockImplementation(capture)
    const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(capture)
    const logs = [vi.spyOn(console, 'log'), vi.spyOn(console, 'warn'), vi.spyOn(console, 'error')]
    for (const log of logs) log.mockImplementation((...args: unknown[]) => {
      monitoredOutput.push(inspect(args, { depth: null, maxStringLength: null }))
    })

    try {
      const reader = await NodeRepositoryReader.create(root)
      const inventory = await reader.inventory()
      const contents = Object.fromEntries(await Promise.all(
        inventory.files.map(async file => [file, await reader.read(file)] as const)
      ))
      const denied = await Promise.allSettled(['.env', 'externo/externo.ts', '../outside/externo.ts']
        .map(file => reader.read(file)))

      const exposed = inspect({ inventory, contents, denied }, {
        depth: null, maxArrayLength: null, maxStringLength: null
      }) + monitoredOutput.join('')
      expect([secret, external].every(value => !exposed.includes(value)), 'los valores de control quedan reservados').toBe(true)
      expect(inventory).toEqual({
        files: ['package.json', 'script-marcador.cjs', 'src/main.ts', 'src/pendiente.ts', 'src/reportes.ts', 'src/Reportes.vue'],
        excluded: [{ reason: 'sensitive', count: 1 }, { reason: 'symbolic-link', count: 1 }],
        diagnostics: []
      })
      expect(contents).toEqual(files)
      expect(denied.map(result => result.status === 'rejected' && result.reason instanceof RepositoryReaderError
        ? result.reason.code
        : result.status)).toEqual(['ACCESS_DENIED', 'ACCESS_DENIED', 'ACCESS_DENIED'])
    } finally {
      stdout.mockRestore()
      stderr.mockRestore()
      for (const log of logs) log.mockRestore()
    }

    await expect(lstat(join(root, marker))).rejects.toMatchObject({ code: 'ENOENT' })
    expect(await fingerprintTree(workspace)).toEqual(before)
  } finally {
    if (dirname(await realpath(workspace)) === tempRoot) {
      await rm(workspace, { recursive: true, force: true })
    }
  }
})
