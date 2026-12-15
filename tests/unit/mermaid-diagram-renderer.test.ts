import { describe, expect, it } from 'vitest'
import { MermaidDiagramRenderer } from '../../src/adapters/out/mermaid/mermaid-diagram-renderer.ts'

const renderer = new MermaidDiagramRenderer()

describe('Generador de Mermaid', () => {
  it('dibuja un archivo aislado como un único nodo', () => {
    expect(renderer.render('src/aislado.ts', [])).toBe('flowchart TD\n  n0["src/aislado.ts"]')
  })

  it('codifica la puntuación y los saltos de línea de una etiqueta sin añadir declaraciones', () => {
    const file = 'src/Panel "A" [v2] & <b>#10; `fin`\n.ts'
    const result = renderer.render(file, [{ source: file, target: 'src/niño.ts' }])

    expect(result.split('\n')).toEqual([
      'flowchart TD',
      '  n0["src/Panel #34;A#34; #91;v2#93; #38; #60;b#62;#35;10#59; #96;fin#96;#10;.ts"]',
      '  n1["src/niño.ts"]',
      '  n0 --> n1'
    ])
  })

  it('usa identificadores diferentes para rutas distintas y reutiliza el nodo en un ciclo', () => {
    const result = renderer.render('src/main.ts', [
      { source: 'src/main.ts', target: 'src/A [x].ts' },
      { source: 'src/a [x].ts', target: 'src/main.ts' },
      { source: 'src/main.ts', target: 'src/main.ts' }
    ])

    expect(result.split('\n')).toEqual([
      'flowchart TD',
      '  n0["src/main.ts"]',
      '  n1["src/A #91;x#93;.ts"]',
      '  n2["src/a #91;x#93;.ts"]',
      '  n0 --> n1', '  n2 --> n0', '  n0 --> n0'
    ])
  })
})
