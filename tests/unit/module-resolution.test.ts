import { describe, expect, it } from 'vitest'
import { createModuleResolver } from '../../src/domain/module-resolution.ts'

const resolveModule = createModuleResolver([
  'src/util.ts', 'src/util.ts.js', 'src/util.ts/index.js',
  'src/untyped', 'src/untyped.ts',
  'src/panel.ts', 'src/panel/index.ts', 'src/widgets/index.vue', 'src/widgets/index.js',
  'src/tool.TS', 'shared/main.js', 'index.ts'
], name => name === 'node:test')

describe('Resolución pura sobre el inventario', () => {
  it('prefiere ruta exacta, después extensión, y respeta una solicitud de directorio', () => {
    expect(resolveModule('src/main.ts', './util.ts')).toEqual({ category: 'internal', target: 'src/util.ts' })
    expect(resolveModule('src/main.ts', './panel')).toEqual({ category: 'internal', target: 'src/panel.ts' })
    expect(resolveModule('src/main.ts', './panel/')).toEqual({ category: 'internal', target: 'src/panel/index.ts' })
    expect(resolveModule('src/main.ts', './tool')).toEqual({ category: 'internal', target: 'src/tool.TS' })
    expect(resolveModule('src/main.ts', './../shared/main.js')).toEqual({ category: 'internal', target: 'shared/main.js' })
    expect(resolveModule('src/main.ts', '..')).toEqual({ category: 'internal', target: 'index.ts' })
  })

  it('señala un destino exacto de tipo no analizable aunque exista otro con una extensión compatible', () => {
    expect(resolveModule('src/main.ts', './untyped')).toEqual({
      category: 'unresolved', code: 'UNSUPPORTED_TARGET', name: './untyped'
    })
    expect(resolveModule('src/main.ts', '@scope/tools/build')).toEqual({ category: 'external', name: '@scope/tools/build' })
  })

  it('registra un empate entre archivos index y mantiene la identidad de las rutas', () => {
    expect(resolveModule('src/main.ts', './widgets')).toEqual({
      category: 'unresolved', name: './widgets', code: 'AMBIGUOUS_MODULE',
      candidates: ['src/widgets/index.js', 'src/widgets/index.vue']
    })
    expect(resolveModule('src/main.ts', './Tool')).toMatchObject({ category: 'unresolved', code: 'UNRESOLVED' })
  })

  it('protege referencias externas al alcance y evita publicar nombres excluidos o URL', () => {
    for (const name of ['../../CONTROL_EXTERNO', '/tmp/CONTROL_EXTERNO', 'C:\\CONTROL_EXTERNO']) {
      expect(resolveModule('src/main.ts', name)).toEqual({ category: 'unresolved', code: 'REFERENCE_OUT_OF_SCOPE' })
    }
    for (const name of ['./.env', './private.PEM', 'https://usuario:CONTROL_URL@ejemplo.invalid/script']) {
      expect(resolveModule('src/main.ts', name)).toEqual({ category: 'unresolved', code: 'UNRESOLVED' })
    }
    expect(resolveModule('src/main.ts', 'node:test')).toEqual({ category: 'native', name: 'node:test' })
    expect(resolveModule('src/main.ts', 'node:desconocido')).toEqual({ category: 'unresolved', code: 'UNRESOLVED' })
  })
})
