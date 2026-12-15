export type ExclusionReason = 'ignored' | 'sensitive' | 'symbolic-link' | 'unsupported'

export interface InventoryDiagnostic {
  code: 'ACCESS_DENIED' | 'DIRECTORY_UNREADABLE' | 'FILE_UNREADABLE'
  file: string
}

export interface RepositoryInventory {
  files: readonly string[]
  excluded: readonly { reason: ExclusionReason; count: number }[]
  diagnostics: readonly InventoryDiagnostic[]
}

export interface RepositoryReader {
  /** Rutas relativas ordenadas, exclusiones agrupadas y fallos aislados. */
  inventory(): Promise<RepositoryInventory>
  /** Lee como UTF-8 un identificador relativo con separadores `/`. */
  read(file: string): Promise<string>
}

export type RepositoryReaderErrorCode = 'ACCESS_DENIED' | 'ROOT_UNAVAILABLE' | 'FILE_UNREADABLE'

export class RepositoryReaderError extends Error {
  readonly code: RepositoryReaderErrorCode
  declare readonly file?: string

  constructor(code: RepositoryReaderErrorCode, file?: string) {
    super(code)
    this.name = 'RepositoryReaderError'
    this.code = code
    if (file !== undefined) this.file = file
  }
}
