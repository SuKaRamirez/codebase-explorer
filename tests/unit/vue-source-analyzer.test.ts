import { parseCache } from '@vue/compiler-sfc'
import { describe, expect, it } from 'vitest'
import { TypeScriptSourceAnalyzer } from '../../src/adapters/out/analyzers/typescript-source-analyzer.ts'
import { VueSourceAnalyzer } from '../../src/adapters/out/analyzers/vue-source-analyzer.ts'
import type { SourceAnalyzer } from '../../src/application/ports/source-analyzer.ts'

const analyzer: SourceAnalyzer = new VueSourceAnalyzer(new TypeScriptSourceAnalyzer())

describe('Analizador de componentes Vue', () => {
  it('conserva la línea 2 de Reportes.vue con script setup', () => {
    const source = ['<script setup lang="ts">', "import { listar } from './reportes'", '</script>'].join('\n')

    expect(analyzer.analyze('src/Reportes.vue', source)).toEqual({
      status: 'analyzed', kind: 'vue', diagnostics: [],
      references: [{ kind: 'import', specifier: './reportes', line: 2, column: 1 }]
    })
  })

  it('mantiene declaraciones repetidas en ambos bloques y en la misma línea con CRLF', () => {
    const source = [
      '<template><div /></template>',
      `<script setup lang="ts">  import './shared'; import './shared';`,
      "    const value = require('./shared');",
      '</script>',
      `<script lang="ts">import './shared'; export * from './api';</script>`,
      "<style> /* import './estilo'; */ </style>"
    ].join('\r\n')

    expect(analyzer.analyze('src/Reportes.vue', source)).toEqual({
      status: 'analyzed', kind: 'vue', diagnostics: [],
      references: [
        { kind: 'import', specifier: './shared', line: 2, column: 27 },
        { kind: 'import', specifier: './shared', line: 2, column: 46 },
        { kind: 'require', specifier: './shared', line: 3, column: 19 },
        { kind: 'import', specifier: './shared', line: 5, column: 19 },
        { kind: 'reexport', specifier: './api', line: 5, column: 38 }
      ]
    })
  })

  it('analiza script normal como JavaScript por defecto y cuenta los saltos originales', () => {
    const source = '<!-- comentario -->\r<template><div /></template>\u2028<script>\n  import "./util.js";\n</script>'

    expect(analyzer.analyze('src/Normal.vue', source)).toEqual({
      status: 'analyzed', kind: 'vue', diagnostics: [],
      references: [{ kind: 'import', specifier: './util.js', line: 4, column: 3 }]
    })
  })

  it('ubica un error del bloque TypeScript en la columna original y marca el componente como fallido', () => {
    const source = [
      `<script lang="ts">import './valido';</script>`,
      `<script setup lang="ts">  const value = ; const control = 'VALOR_FICTICIO_VUE';</script>`
    ].join('\n')

    const result = analyzer.analyze('src/Malformado.vue', source)

    expect(JSON.stringify(result).includes('VALOR_FICTICIO_VUE')).toBe(false)
    expect(result).toEqual({
      status: 'failed', kind: 'vue', references: [],
      diagnostics: [{ code: 'SYNTAX_ERROR', line: 2, column: 41 }]
    })
  })

  it('comunica un error estructural del componente mediante código y posición', () => {
    const source = "<script>import './primero'</script>\r\n<script>import './duplicado'</script>"

    expect(analyzer.analyze('src/Duplicado.vue', source)).toEqual({
      status: 'failed', kind: 'vue', references: [],
      diagnostics: [{ code: 'SYNTAX_ERROR', line: 2, column: 1 }]
    })
  })

  it('conserva un diagnóstico estructural cuando Vue no proporciona una posición', () => {
    expect(analyzer.analyze('src/Vacio.vue', ' ')).toEqual({
      status: 'failed', kind: 'vue', references: [], diagnostics: [{ code: 'SYNTAX_ERROR' }]
    })
  })

  it.each(['<script lang="coffee">import "./fuera"</script>', '<script src="./fuera.ts"></script>'])(
    'señala un bloque fuera del alcance del analizador', script => {
      const result = analyzer.analyze('src/Especial.vue', `<template><div /></template>\n${script}`)

      expect(result).toMatchObject({
        status: 'failed', kind: 'vue', references: [], diagnostics: [{ code: 'UNSUPPORTED_SCRIPT', line: 2 }]
      })
      expect(JSON.stringify(result).includes('./fuera')).toBe(false)
    }
  )

  it('admite un componente de solo plantilla y distingue los archivos .vue', () => {
    expect(analyzer.supports('src/Reportes.VUE')).toBe(true)
    expect(analyzer.supports('src/main.ts')).toBe(false)
    expect(analyzer.analyze('src/main.ts', '')).toEqual({ status: 'unsupported' })
    expect(analyzer.analyze('src/Plantilla.vue', '<template><div>{{ value as string }}</div></template>')).toEqual({
      status: 'analyzed', kind: 'vue', references: [], diagnostics: []
    })
  })

  it('retira el texto completo del componente de la caché del compilador', () => {
    const source = "<script>import './control-cache';</script>"

    expect(analyzer.analyze('src/Cache.vue', source)).toMatchObject({ status: 'analyzed' })
    expect([...parseCache.values()].some(result => result.descriptor.source === source)).toBe(false)
  })
})
