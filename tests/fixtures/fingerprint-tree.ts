import { createHash } from 'node:crypto'
import { lstat, readFile, readdir, readlink } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'

interface Fingerprint {
  type: 'file' | 'directory' | 'symbolic-link'
  modified: number
  mode: number
  sha256?: string
}

function sha256(bytes: Buffer | string): string {
  return createHash('sha256').update(bytes).digest('hex')
}

export async function fingerprintTree(root: string): Promise<Map<string, Fingerprint>> {
  const fingerprints = new Map<string, Fingerprint>()

  async function visit(directory: string): Promise<void> {
    for (const name of await readdir(directory)) {
      const path = join(directory, name)
      const id = relative(root, path).split(sep).join('/')
      const stat = await lstat(path)
      const metadata = { modified: stat.mtimeMs, mode: stat.mode }

      if (stat.isSymbolicLink()) {
        fingerprints.set(id, { type: 'symbolic-link', sha256: sha256(await readlink(path)), ...metadata })
      } else if (stat.isDirectory()) {
        fingerprints.set(id, { type: 'directory', ...metadata })
        await visit(path)
      } else if (stat.isFile()) {
        fingerprints.set(id, { type: 'file', sha256: sha256(await readFile(path)), ...metadata })
      } else {
        throw new Error('Tipo de entrada inesperado en la carpeta de prueba')
      }
    }
  }

  await visit(root)
  return fingerprints
}
