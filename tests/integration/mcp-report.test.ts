import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { reportesSources, writeReportesFixture } from '../fixtures/reportes.ts'

const run = promisify(execFile)
const entrypoint = fileURLToPath(new URL('../../examples/mcp-report.ts', import.meta.url))

describe('Informe Markdown mediante un cliente MCP local', () => {
  let tempRoot: string
  let root: string

  beforeEach(async () => {
    root = ''
    tempRoot = await realpath(tmpdir())
    root = await mkdtemp(join(tempRoot, 'codebase-report-'))
  })

  afterEach(async () => {
    if (root && dirname(root) === tempRoot) await rm(root, { recursive: true, force: true })
  })

  function report(file: string) {
    return run(process.execPath, [entrypoint, root, file], { timeout: 15_000 })
  }

  async function inventory() {
    const entries = await readdir(root, { recursive: true, withFileTypes: true })
    const paths = entries.filter(entry => entry.isFile()).map(entry => join(entry.parentPath, entry.name)).sort()
    return Promise.all(paths.map(async path => [path, await readFile(path)] as const))
  }

  it('informa las dos flechas de Reportes, las declaraciones repetidas y los límites de la evidencia', async () => {
    await writeReportesFixture(root)
    await writeFile(join(root, 'src/Reportes.vue'), reportesSources['src/Reportes.vue']
      .replace('</script>', "import './reportes'\n</script>"))
    await writeFile(join(root, 'package.json'), JSON.stringify({ dependencies: { vue: '3.5.47' } }))
    const before = await inventory()

    const { stdout, stderr } = await report('src/Reportes.vue')

    expect(stderr).toBe('')
    expect(stdout.match(/\b[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}\b/g)).toHaveLength(1)
    expect(stdout).toMatch(/\d{4}-\d{2}-\d{2}T[\d:.]+Z/)
    for (const section of ['Alcance', 'Cobertura', 'Guía de lectura', 'Diagrama', 'Evidencias', 'Limitaciones']) {
      expect(stdout).toContain(`## ${section}`)
    }
    expect(stdout).toContain('Archivos analizados: 4')
    expect(stdout).toContain('Exclusiones por `sensitive`: 1')
    expect(stdout).toContain('Entrada inferida `src/main.ts`')
    expect(stdout).toContain('`vue` declarado en `package.json:1`')
    expect(stdout).toContain('Referencias sin resolver en el repositorio: 1')
    expect(stdout).toContain('`UNRESOLVED` en `src/pendiente.ts:1`')
    expect(stdout).toContain('las llamadas HTTP y la posibilidad de eliminar archivos quedan sin determinar')
    const mermaid = stdout.match(/```mermaid\r?\n([\s\S]+?)\r?\n```/)?.[1]
    expect(mermaid?.match(/ --> /g)).toHaveLength(2)
    expect(stdout).toContain('`src/main.ts` → `src/Reportes.vue` · `import` en `src/main.ts:1`')
    expect(stdout).toContain('`src/Reportes.vue` → `src/reportes.ts` · `import` en `src/Reportes.vue:2`, `import` en `src/Reportes.vue:3`')
    expect(stdout).not.toContain('CONTROL_FICTICIO_REPORTES')
    expect(await inventory()).toEqual(before)
  }, 20_000)

  it('devuelve los candidatos ambiguos y el error de archivo ausente por stderr', async () => {
    await mkdir(join(root, 'admin'))
    await writeFile(join(root, 'lista.ts'), 'export {}')
    await writeFile(join(root, 'admin', 'lista.ts'), 'export {}')

    await expect(report('lista.ts')).rejects.toMatchObject({ code: 1, stdout: '',
      stderr: expect.stringMatching(/AMBIGUOUS_FILE[\s\S]*\.\/lista\.ts[\s\S]*admin\/lista\.ts/) })
    await expect(report('ausente.ts')).rejects.toMatchObject({ code: 1, stdout: '', stderr: expect.stringContaining('FILE_NOT_FOUND') })
    expect((await report('./lista.ts')).stdout).toContain('0 relaciones devueltas por la consulta y 0 flechas en el diagrama.')
  }, 25_000)

  it('señala qué herramientas recortaron sus listas y preserva la cobertura global', async () => {
    const targets = Array.from({ length: 53 }, (_, index) => `destino-${String(index).padStart(2, '0')}`)
    await Promise.all(targets.map(file => writeFile(join(root, `${file}.ts`), 'export {}')))
    const imports = targets.map(file => `import './${file}'`)
    imports.push(...Array.from({ length: 102 }, () => "import './destino-00'"))
    await writeFile(join(root, 'origen.ts'), imports.join('\n'))

    const { stdout } = await report('origen.ts')

    expect(stdout).toContain('Relaciones internas del repositorio: 53')
    expect(stdout).toContain('53 relaciones devueltas por la consulta y 50 flechas en el diagrama.')
    expect(stdout).toContain('Respuesta recortada de `get_dependencies`')
    expect(stdout).toContain('Respuesta recortada de `generate_diagram`')
    expect(stdout).not.toContain('Respuesta recortada de `scan_repository`')
    expect(stdout).toContain('Punto de entrada desconocido')
    expect(stdout.match(/ --> /g)).toHaveLength(50)
    expect(stdout).toContain('`origen.ts:152`')
    expect(stdout).not.toContain('`origen.ts:153`')
    expect(stdout).not.toContain('destino-50.ts')
  }, 20_000)
})
