import { describe, expect, it } from 'vitest'
import { JsonManifestReader } from '../../src/adapters/out/analyzers/json-manifest-reader.ts'

const reader = new JsonManifestReader()

describe('Lector de manifiestos JSON', () => {
  it('respeta las claves efectivas y localiza declaraciones con BOM, CRLF y escapes', () => {
    const text = '\uFEFF' + [
      '{',
      '  "main": "anterior.js",',
      '  "dependencies": { "obsoleto": "1" },',
      '  "dependencies": {',
      '    "v\\u0075e": "1",',
      '    "vue": "2",',
      '    "@acme/kit": "https://CONTROL_FICTICIO@ejemplo.invalid/kit",',
      '    "ruta/invalida": "1",',
      '    "sin-version-valida": false',
      '  },',
      '  "devDependencies": { "vitest": "1" },',
      '  "peerDependencies": { "react": "1" },',
      '  "optionalDependencies": { "extra": "1" },',
      '  "main":',
      '    "src/main.js"',
      '}'
    ].join('\r\n')

    expect(reader.parse(text)).toEqual({
      status: 'analyzed',
      main: { path: 'src/main.js', line: 14 },
      dependencies: [
        { name: 'vue', line: 6 }, { name: '@acme/kit', line: 7 },
        { name: 'vitest', line: 11 }, { name: 'react', line: 12 }, { name: 'extra', line: 13 }
      ]
    })
  })

  it.each(['[]', '{"main":"src/main.js",}', '{/* comentario */ "main":"src/main.js"}'])(
    'rechaza un manifiesto fuera del formato JSON de paquete', text => {
      expect(reader.parse(text)).toEqual({ status: 'failed' })
    }
  )
})
