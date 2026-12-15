import type { Direction, Scan, buildIndex } from '../../domain/graph.ts'
import { comparePaths } from '../../domain/path-order.ts'
import { repositoryExclusion } from '../../domain/repository-exclusions.ts'
import { responseListLimit } from '../response-limits.ts'

interface DependenciesInput {
  scan: Scan
  index: Pick<ReturnType<typeof buildIndex>, 'locateFile' | 'query' | 'coverage'>
}

type ErrorCode = 'INVALID_ARGUMENT' | 'ACCESS_DENIED' | 'FILE_NOT_FOUND' | 'AMBIGUOUS_FILE'

function queryError(code: ErrorCode, message: string, candidates?: readonly string[]) {
  return { ok: false as const, error: { code, message, ...(candidates ? { candidates } : {}) } }
}

export function getDependencies({ scan, index }: DependenciesInput, file: string, direction: Direction = 'both') {
  if (typeof file !== 'string' || !file) {
    return queryError('INVALID_ARGUMENT', 'Indica una ruta relativa o un nombre de archivo.')
  }
  if (direction !== 'incoming' && direction !== 'outgoing' && direction !== 'both') {
    return queryError('INVALID_ARGUMENT', 'Selecciona una dirección de consulta válida.')
  }

  const segments = file.split('/')
  if (/^(?:\/|[a-z]:|[a-z][a-z\d+.-]*:\/\/)|[\\\0]/i.test(file) ||
    segments.some(segment => segment === '..' || repositoryExclusion(segment))) {
    return queryError('ACCESS_DENIED', 'Elige una ruta permitida dentro del repositorio.')
  }
  const path = segments.filter(segment => segment && segment !== '.').join('/')
  if (!path) return queryError('INVALID_ARGUMENT', 'Indica una ruta relativa o un nombre de archivo.')

  const match = index.locateFile(segments.length > 1 ? { path } : { name: path })
  if (match.status === 'not-found') {
    return queryError('FILE_NOT_FOUND', 'El archivo no pertenece al inventario consultable.')
  }
  if (match.status === 'ambiguous') {
    if (match.paths.length > responseListLimit) {
      return queryError('AMBIGUOUS_FILE', 'Indica la ruta relativa completa.')
    }
    // Un prefijo ./ distingue la ruta de un archivo de raíz de una búsqueda por nombre.
    const candidates = match.paths.map(candidate => candidate.includes('/') ? candidate : `./${candidate}`).sort(comparePaths)
    return queryError('AMBIGUOUS_FILE', 'Selecciona una ruta relativa.', candidates)
  }

  const warnings = [...scan.diagnostics]
  if (match.analysisStatus === 'failed') warnings.push({ code: 'FILE_INCOMPLETE', file: match.path })
  return {
    ok: true as const,
    scanId: scan.scanId,
    scannedAt: scan.scannedAt,
    coverage: index.coverage,
    warnings,
    ...index.query(match.path, direction)
  }
}
