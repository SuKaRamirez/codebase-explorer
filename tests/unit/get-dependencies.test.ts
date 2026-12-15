import { describe, expect, it } from 'vitest'
import { getDependencies } from '../../src/application/use-cases/get-dependencies.ts'
import { buildIndex, type Scan } from '../../src/domain/graph.ts'
import { sample } from '../fixtures/scan.ts'

function projectWith(paths: string[]) {
  const scan: Scan = {
    ...sample(),
    files: paths.map(path => ({ path, kind: 'ts', status: 'analyzed' })),
    dependencies: [], other: [], diagnostics: [], excluded: []
  }
  return { scan, index: buildIndex(scan) }
}

describe('Selección de archivos en una consulta', () => {
  it('permite seleccionar el archivo raíz entre homónimos usando ./', () => {
    const project = projectWith(['lista.ts', 'admin/lista.ts', 'public/lista.ts'])

    expect(getDependencies(project, 'lista.ts')).toMatchObject({
      ok: false, error: { code: 'AMBIGUOUS_FILE', candidates: ['./lista.ts', 'admin/lista.ts', 'public/lista.ts'] }
    })
    expect(getDependencies(project, './lista.ts')).toMatchObject({ ok: true, file: 'lista.ts', edges: [], other: [] })
    expect(getDependencies(project, 'public/./lista.ts')).toMatchObject({ ok: true, file: 'public/lista.ts' })
  })

  it.each([100, 101])('aplica el límite de candidatos en una consulta con %i coincidencias', count => {
    const paths = Array.from({ length: count }, (_, index) => `carpeta-${String(index).padStart(3, '0')}/lista.ts`)
    const project = projectWith([...paths].reverse())
    const result = getDependencies(project, 'lista.ts')

    expect(result).toMatchObject({ ok: false, error: { code: 'AMBIGUOUS_FILE' } })
    if (count === 100) expect(result).toMatchObject({ error: { candidates: paths } })
    else expect(result).not.toHaveProperty('error.candidates')
    expect(getDependencies(project, paths[0])).toMatchObject({ ok: true, file: paths[0] })
  })

  it('rechaza rutas fuera del alcance y excluidas sin reproducir la entrada', () => {
    const project = projectWith(['lista.ts'])
    for (const file of ['/tmp/CONTROL_EXTERNO.ts', '../CONTROL_EXTERNO.ts', 'C:\\CONTROL_EXTERNO.ts', 'src/.env']) {
      const result = getDependencies(project, file)

      expect(result).toMatchObject({ ok: false, error: { code: 'ACCESS_DENIED' } })
      expect(JSON.stringify(result).includes(file)).toBe(false)
    }
    expect(getDependencies(project, '')).toMatchObject({ ok: false, error: { code: 'INVALID_ARGUMENT' } })
  })
})
