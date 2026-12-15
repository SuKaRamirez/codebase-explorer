import { constants, type BigIntStats } from 'node:fs'
import { lstat, open, readdir, realpath } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'
import { comparePaths } from '../../../domain/path-order.ts'
import { repositoryExclusion } from '../../../domain/repository-exclusions.ts'
import {
  RepositoryReaderError,
  type ExclusionReason,
  type InventoryDiagnostic,
  type RepositoryInventory,
  type RepositoryReader,
  type RepositoryReaderErrorCode
} from '../../../application/ports/repository-reader.ts'

interface CheckedPath {
  path: string
  stat: BigIntStats
}

type InventoryEntry =
  | { kind: 'directory' | 'file' | 'unreadable'; name: string }
  | { kind: 'excluded'; reason: ExclusionReason }

const windowsAlias = /[<>:"|?*\x00-\x1f]|[. ]$|^(?:con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)[1-9¹²³]) *(?:\.|$)/i

function exclusionReason(segment: string): ExclusionReason | undefined {
  if (!segment || segment === '.' || segment === '..' || /[\\/\0]|^[a-z]:/i.test(segment)) {
    return 'unsupported'
  }
  if (process.platform === 'win32' && windowsAlias.test(segment)) return 'unsupported'

  return repositoryExclusion(segment)
}

function relativeSegments(path: string): string[] {
  const segments = path.split('/')
  if (segments.some(exclusionReason)) throw new RepositoryReaderError('ACCESS_DENIED')
  return segments
}

function sameFile(left: BigIntStats, right: BigIntStats): boolean {
  return left.dev === right.dev && left.ino === right.ino
}

async function withReaderError<T>(code: RepositoryReaderErrorCode, operation: () => Promise<T>, file?: string): Promise<T> {
  try {
    return await operation()
  } catch (error) {
    if (error instanceof RepositoryReaderError) throw error
    throw new RepositoryReaderError(code, file)
  }
}

async function checkPath(root: CheckedPath, segments: readonly string[]): Promise<CheckedPath> {
  let path = root.path
  let stat = await withReaderError('ROOT_UNAVAILABLE', () => lstat(path, { bigint: true }))
  if (!stat.isDirectory() || !sameFile(stat, root.stat)) {
    throw new RepositoryReaderError('ACCESS_DENIED')
  }

  for (const segment of segments) {
    if (!stat.isDirectory()) throw new RepositoryReaderError('ACCESS_DENIED')
    path = join(path, segment)
    stat = await lstat(path, { bigint: true })
    if (stat.isSymbolicLink()) throw new RepositoryReaderError('ACCESS_DENIED')
  }

  if (relative(path, await realpath(path)) !== '') {
    throw new RepositoryReaderError('ACCESS_DENIED')
  }
  return { path, stat }
}

async function inventoryEntry(directory: string, name: string): Promise<InventoryEntry> {
  const reason = exclusionReason(name)
  if (reason) return { kind: 'excluded', reason }

  let stat: BigIntStats
  try {
    stat = await lstat(join(directory, name), { bigint: true })
  } catch {
    return { kind: 'unreadable', name }
  }
  if (stat.isSymbolicLink()) return { kind: 'excluded', reason: 'symbolic-link' }
  if (stat.isDirectory()) return { kind: 'directory', name }
  if (stat.isFile()) return { kind: 'file', name }
  return { kind: 'excluded', reason: 'unsupported' }
}

async function inventoryDirectory(root: CheckedPath, segments: readonly string[]): Promise<InventoryEntry[]> {
  const directory = await checkPath(root, segments)
  if (!directory.stat.isDirectory()) throw new RepositoryReaderError('ACCESS_DENIED')

  const entries: InventoryEntry[] = []
  for (const rawName of await readdir(directory.path, { encoding: 'buffer' })) {
    const name = rawName.toString('utf8')
    entries.push(Buffer.from(name).equals(rawName)
      ? await inventoryEntry(directory.path, name)
      : { kind: 'excluded', reason: 'unsupported' })
  }
  const confirmed = await checkPath(root, segments)
  if (!sameFile(directory.stat, confirmed.stat)) throw new RepositoryReaderError('ACCESS_DENIED')
  return entries
}

export class NodeRepositoryReader implements RepositoryReader {
  readonly #authorizedRoot: CheckedPath
  readonly #selection: readonly string[]

  private constructor(authorizedRoot: CheckedPath, selection: readonly string[]) {
    this.#authorizedRoot = authorizedRoot
    this.#selection = selection
  }

  static async create(authorizedRoot: string, path = '.'): Promise<NodeRepositoryReader> {
    const selection = path === '.' ? [] : relativeSegments(path)
    return withReaderError('ROOT_UNAVAILABLE', async () => {
      if (!authorizedRoot) throw new RepositoryReaderError('ROOT_UNAVAILABLE')
      const configured = resolve(authorizedRoot)
      if (process.platform === 'win32' && configured.startsWith('\\\\')) {
        throw new RepositoryReaderError('ACCESS_DENIED')
      }
      const stat = await lstat(configured, { bigint: true })
      if (stat.isSymbolicLink()) throw new RepositoryReaderError('ACCESS_DENIED')
      if (!stat.isDirectory()) throw new RepositoryReaderError('ROOT_UNAVAILABLE')

      const root = { path: await realpath(configured), stat }
      const selected = await checkPath(root, selection)
      if (!selected.stat.isDirectory()) throw new RepositoryReaderError('ROOT_UNAVAILABLE')
      return new NodeRepositoryReader(root, selection)
    })
  }

  async inventory(): Promise<RepositoryInventory> {
    return withReaderError('ROOT_UNAVAILABLE', async () => {
      const pending = [this.#selection]
      const files: string[] = []
      const excluded = new Map<ExclusionReason, number>()
      const diagnostics: InventoryDiagnostic[] = []

      while (pending.length > 0) {
        const segments = pending.pop()!
        let entries: InventoryEntry[]
        try {
          entries = await inventoryDirectory(this.#authorizedRoot, segments)
        } catch (error) {
          const code = error instanceof RepositoryReaderError ? error.code : 'DIRECTORY_UNREADABLE'
          if (segments === this.#selection || code === 'ROOT_UNAVAILABLE') throw error
          diagnostics.push({
            code,
            file: segments.slice(this.#selection.length).join('/')
          })
          continue
        }

        for (const entry of entries) {
          if (entry.kind === 'excluded') {
            excluded.set(entry.reason, (excluded.get(entry.reason) ?? 0) + 1)
            continue
          }
          const next = [...segments, entry.name]
          const file = next.slice(this.#selection.length).join('/')
          if (entry.kind === 'directory') pending.push(next)
          if (entry.kind === 'file') files.push(file)
          if (entry.kind === 'unreadable') diagnostics.push({ code: 'FILE_UNREADABLE', file })
        }
      }

      const selected = await checkPath(this.#authorizedRoot, this.#selection)
      if (!selected.stat.isDirectory()) throw new RepositoryReaderError('ROOT_UNAVAILABLE')
      return {
        files: files.sort(comparePaths),
        excluded: [...excluded].sort(([left], [right]) => comparePaths(left, right))
          .map(([reason, count]) => ({ reason, count })),
        diagnostics: diagnostics.sort((left, right) => comparePaths(left.file, right.file))
      }
    })
  }

  async read(file: string): Promise<string> {
    const segments = [...this.#selection, ...relativeSegments(file)]
    return withReaderError('FILE_UNREADABLE', async () => {
      const expected = await checkPath(this.#authorizedRoot, segments)
      if (!expected.stat.isFile()) throw new RepositoryReaderError('ACCESS_DENIED')

      const flags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0)
      const handle = await open(expected.path, flags)
      try {
        // Revalida la ruta antes de leer y comprueba la identidad del archivo abierto.
        const opened = await handle.stat({ bigint: true })
        const confirmed = await checkPath(this.#authorizedRoot, segments)
        if (!opened.isFile() || !sameFile(opened, expected.stat) || !sameFile(opened, confirmed.stat)) {
          throw new RepositoryReaderError('ACCESS_DENIED')
        }
        return await handle.readFile('utf8')
      } finally {
        await handle.close()
      }
    }, file)
  }
}
