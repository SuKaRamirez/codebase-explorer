import type { Scan } from '../../src/domain/graph.ts'

export const screen = 'src/Reportes.vue'
export function sample(): Scan {
  return {
    scanId: 'scan-01', scannedAt: '2026-12-14T16:00:00Z',
    repository: {id: 'demo', root: '.'},
    files: ['src/main.ts', screen, 'src/reportes.ts', 'src/pendiente.ts'].map(path => ({
      path, kind: path === screen ? 'vue' : 'ts', status: 'analyzed'
    })),
    dependencies: [
      {source: 'src/main.ts', target: screen, evidence: [{line: 1, column: 1, kind: 'import'}]},
      {source: screen, target: 'src/reportes.ts', evidence: [{line: 2, column: 1, kind: 'import'}]}
    ],
    other: [{source:'src/pendiente.ts', category:'unresolved', line:1, column:1}],
    diagnostics: [{code:'UNRESOLVED', file:'src/pendiente.ts', line:1}],
    excluded: [{reason:'sensitive', count:1}], technologies: [], entries: []
  }
}
