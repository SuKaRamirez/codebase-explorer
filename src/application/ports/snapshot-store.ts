import type { Scan, buildIndex } from '../../domain/graph.ts'

export interface ScanSnapshot {
  readonly scan: Scan
  readonly index: ReturnType<typeof buildIndex>
}

export interface SnapshotStore {
  /** Devuelve el índice vigente como dato de solo lectura para los casos de uso. */
  get(scanId: string): ScanSnapshot | undefined
  /** Publica el resultado completo. Devuelve undefined si ya hay un escaneo en curso. */
  replace(build: (scanId: string) => Promise<ScanSnapshot>): Promise<ScanSnapshot | undefined>
}
