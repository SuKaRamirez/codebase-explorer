import { describe, expect, it } from 'vitest'
import { TypeScriptSourceAnalyzer } from '../../src/adapters/out/analyzers/typescript-source-analyzer.ts'
import type { SourceAnalyzer } from '../../src/application/ports/source-analyzer.ts'

const analyzer: SourceAnalyzer = new TypeScriptSourceAnalyzer()

describe('Analizador de JavaScript y TypeScript', () => {
  it('extrae referencias de JavaScript con líneas CRLF y distingue declaraciones en la misma línea', () => {
    const source = [
      "// import './comentario.js'",
      "  import './setup.js'; import x from './setup.js';",
      "  export { x } from './x.js';",
      "export * as helpers from './helpers.js';",
      "const service = require('./service.js');",
      `const note = "require('./texto.js')"; loader.require('./metodo.js'); import('./dinamica.js');`,
      'export { service };'
    ].join('\r\n')

    expect(analyzer.analyze('src/main.js', source)).toEqual({
      status: 'analyzed',
      kind: 'js',
      references: [
        { kind: 'import', specifier: './setup.js', line: 2, column: 3 },
        { kind: 'import', specifier: './setup.js', line: 2, column: 24 },
        { kind: 'reexport', specifier: './x.js', line: 3, column: 3 },
        { kind: 'reexport', specifier: './helpers.js', line: 4, column: 1 },
        { kind: 'require', specifier: './service.js', line: 5, column: 17 }
      ],
      diagnostics: []
    })
  })

  it('conserva referencias de tipo y registra require calculados sin copiar sus expresiones', () => {
    const source = [
      "import type { Model } from './model';",
      "import legacy = require('./legacy');",
      "export type { Model } from './contracts';",
      '  const view: unknown = require(`./view`);',
      "  require(config); require('./' + name);",
      'require(`./${name}`);',
      "require(('./literal'));"
    ].join('\n')

    expect(analyzer.analyze('src/main.ts', source)).toEqual({
      status: 'analyzed',
      kind: 'ts',
      references: [
        { kind: 'import', specifier: './model', line: 1, column: 1 },
        { kind: 'import', specifier: './legacy', line: 2, column: 1 },
        { kind: 'reexport', specifier: './contracts', line: 3, column: 1 },
        { kind: 'require', specifier: './view', line: 4, column: 25 },
        { kind: 'require', line: 5, column: 3 },
        { kind: 'require', line: 5, column: 20 },
        { kind: 'require', line: 6, column: 1 },
        { kind: 'require', specifier: './literal', line: 7, column: 1 }
      ],
      diagnostics: []
    })
  })

  it.each(['src/malformado.js', 'src/malformado.ts'])('reporta la posición de un error de sintaxis en %s', file => {
    const source = "import './previo';\nconst value = ;\nconst token = 'CONTROL_FICTICIO';"

    const result = analyzer.analyze(file, source)

    expect(JSON.stringify(result).includes('CONTROL_FICTICIO')).toBe(false)
    expect(result).toEqual({
      status: 'failed',
      kind: file.endsWith('.js') ? 'js' : 'ts',
      references: [],
      diagnostics: [{ code: 'SYNTAX_ERROR', line: 2, column: 15 }]
    })
  })

  it('usa la gramática de JavaScript para .js y la de TypeScript para .ts', () => {
    const source = 'const result: number = 1;'

    expect(analyzer.analyze('main.js', source)).toMatchObject({ status: 'failed', kind: 'js' })
    expect(analyzer.analyze('main.ts', source)).toEqual({
      status: 'analyzed', kind: 'ts', references: [], diagnostics: []
    })
  })

  it('distingue las extensiones compatibles antes de procesar contenido', () => {
    expect(analyzer.supports('src/MAIN.JS')).toBe(true)
    expect(analyzer.supports('src/main.ts')).toBe(true)
    expect(analyzer.supports('src/Reportes.vue')).toBe(false)
    expect(analyzer.supports('tsconfig.json')).toBe(false)
    expect(analyzer.analyze('src/Reportes.vue', '<script>')).toEqual({ status: 'unsupported' })
  })
})
