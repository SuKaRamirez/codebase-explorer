import { randomUUID } from 'node:crypto'
import type { ScanSnapshot, SnapshotStore } from '../../../application/ports/snapshot-store.ts'

export class MemorySnapshotStore implements SnapshotStore {
  #current?: ScanSnapshot
  #busy = false

  get(scanId: string): ScanSnapshot | undefined {
    return this.#current?.scan.scanId === scanId ? this.#current : undefined
  }

  async replace(build: (scanId: string) => Promise<ScanSnapshot>): Promise<ScanSnapshot | undefined> {
    if (this.#busy) return undefined
    this.#busy = true

    try {
      const scanId = randomUUID()
      const next = await build(scanId)
      if (next.scan.scanId !== scanId) throw Error('INVALID_SCAN_ID')
      this.#current = next
      return next
    } finally {
      this.#busy = false
    }
  }
}
