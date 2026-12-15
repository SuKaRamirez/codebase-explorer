import type { Direction } from '../../domain/graph.ts'
import type { DiagramRenderer } from '../ports/diagram-renderer.ts'
import { RepositoryReaderError, type RepositoryReader } from '../ports/repository-reader.ts'
import type { SnapshotStore } from '../ports/snapshot-store.ts'
import { generateDiagram } from './generate-diagram.ts'
import { getDependencies } from './get-dependencies.ts'
import { getProjectOverview } from './get-project-overview.ts'
import { scanRepository, type ScanRepositoryInput } from './scan-repository.ts'

interface RepositorySessionInput extends Pick<ScanRepositoryInput, 'manifestReader' | 'analyzers' | 'isNativeModule'> {
  store: SnapshotStore
  diagramRenderer: DiagramRenderer
  openReader: (path: string) => Promise<RepositoryReader>
  repositoryId: string
  now?: () => Date
}

function sessionError(code: 'INVALID_ARGUMENT' | 'ACCESS_DENIED' | 'ROOT_UNAVAILABLE' | 'SCAN_BUSY' | 'SCAN_EXPIRED' | 'INTERNAL_ERROR',
  message: string) {
  return { ok: false as const, error: { code, message } }
}

function scanExpired() {
  return sessionError('SCAN_EXPIRED', 'Usa el identificador vigente o inicia un análisis nuevo.')
}

export function createRepositorySession({ store, diagramRenderer, openReader, repositoryId, now = () => new Date(),
  ...analysis }: RepositorySessionInput) {
  return {
    async scanRepository(path = '.') {
      if (typeof path !== 'string' || !path) {
        return sessionError('INVALID_ARGUMENT', 'Indica la raíz o una subcarpeta relativa.')
      }

      try {
        const snapshot = await store.replace(async scanId => {
          const scannedAt = now().toISOString()
          const reader = await openReader(path)
          return scanRepository({ ...analysis, reader, repository: { id: repositoryId, root: path }, scanId, scannedAt })
        })
        if (!snapshot) return sessionError('SCAN_BUSY', 'Espera a que termine el escaneo activo.')

        const { scan, index } = snapshot
        return { ok: true as const, ...structuredClone({
          scanId: scan.scanId,
          scannedAt: scan.scannedAt,
          root: scan.repository.root,
          internalEdges: index.internalEdges,
          coverage: index.coverage,
          warnings: scan.diagnostics
        }) }
      } catch (error) {
        if (error instanceof RepositoryReaderError) {
          if (error.code === 'ACCESS_DENIED') return sessionError('ACCESS_DENIED', 'Elige una ruta permitida dentro del repositorio.')
          if (error.code === 'ROOT_UNAVAILABLE') return sessionError('ROOT_UNAVAILABLE', 'Revisa la carpeta y vuelve a escanear.')
        }
        return sessionError('INTERNAL_ERROR', 'El escaneo no pudo completarse.')
      }
    },

    getProjectOverview(scanId: string) {
      const snapshot = store.get(scanId)
      return snapshot ? { ok: true as const, ...structuredClone(getProjectOverview(snapshot)) } : scanExpired()
    },

    getDependencies(scanId: string, file: string, direction?: Direction) {
      const snapshot = store.get(scanId)
      return snapshot ? structuredClone(getDependencies(snapshot, file, direction)) : scanExpired()
    },

    generateDiagram(scanId: string, file: string, direction?: Direction) {
      const snapshot = store.get(scanId)
      return snapshot ? structuredClone(generateDiagram(snapshot, diagramRenderer, file, direction)) : scanExpired()
    }
  }
}
