import { describe, expect, it } from 'vitest'
import { buildIndex } from '../../src/domain/graph.ts'
import { sample, screen } from '../fixtures/scan.ts'

describe('Índice en memoria', () => {
  const scan = sample()
  const index = buildIndex(scan)
  const first = scan.dependencies[0]
  it('conserva origen y línea en consultas inversas', () => {
    expect(index.query(screen, 'incoming').edges).toEqual([
      {source:'src/main.ts', target:screen, evidence:[{line:1,kind:'import'}]}
    ])
  })
  it('separa las salidas', () => {
    expect(index.query(screen, 'outgoing').edges.map(e => e.target)).toEqual(['src/reportes.ts'])
  })
  it('ordena ambas direcciones igual que el contrato', () => {
    expect(index.query(screen).edges.map(e => e.source)).toEqual(['src/main.ts',screen])
  })
  it('cuenta referencias pendientes sin crear nodos', () => {
    expect(index.coverage.unresolved).toBe(1)
    expect(index.query('src/pendiente.ts').edges).toEqual([])
    expect(index.query('src/pendiente.ts').other).toHaveLength(1)
  })
  it('distingue una ruta inexistente', () => {
    expect(() => index.query('ausente')).toThrow('FILE_NOT_FOUND')
  })
  it('rechaza destinos no inventariados', () => {
    expect(() => buildIndex({...scan, dependencies:[{...first,target:'ausente'}]})).toThrow('INVALID_EDGE')
  })
  it('admite varias declaraciones de una relación', () => {
    const edge = {...first,evidence:[...first.evidence,{...first.evidence[0],column:30}]}
    const graph = buildIndex({...scan,dependencies:[edge]})
    expect(graph.internalEdges).toBe(1)
    expect(graph.query(screen).edges[0].evidence).toHaveLength(2)
  })
  it('rechaza pares duplicados', () => {
    expect(() => buildIndex({...scan, dependencies:[first,first]})).toThrow('INVALID_EDGE')
  })
  it('conserva ciclos sin duplicar relaciones', () => {
    const back = {...first, source:screen, target:first.source}
    expect(buildIndex({...scan,dependencies:[first,back]}).query(screen).edges).toHaveLength(2)
  })
  it('reconstruye el grafo sin alterar la versión previa', () => {
    const next = buildIndex({...scan, dependencies:scan.dependencies.slice(1)})
    expect(next.query(screen,'incoming').edges).toHaveLength(0)
    expect(index.query(screen,'incoming').edges).toHaveLength(1)
  })
})
