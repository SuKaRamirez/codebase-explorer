import type { Diagnostic, Entry, OtherReference, Path, SourceFile, Technology } from './graph.ts'
import type { createModuleResolver } from './module-resolution.ts'
import { packageNameFor } from './package-name.ts'
import { comparePaths } from './path-order.ts'

export interface ManifestData {
  dependencies: readonly { name: string; line: number }[]
  main?: { path: Path; line: number }
}

export interface LocatedManifest extends ManifestData {
  file: Path
}

interface ProjectSummary {
  technologies: Technology[]
  entries: Entry[]
  diagnostics: Diagnostic[]
}

type ResolveModule = ReturnType<typeof createModuleResolver>
const conventionalEntry = /^(?:src\/)?(?:main|index)\.(?:js|ts)$/i

function declaredTarget(manifest: Path, path: string, resolveModule: ResolveModule): Path | undefined {
  if (!path || /^[\/\\]|^[a-z][a-z\d+.-]*:/i.test(path)) return undefined
  const specifier = /^\.{1,2}(?:\/|$)/.test(path) ? path : `./${path}`
  const resolution = resolveModule(manifest, specifier)
  return resolution.category === 'internal' ? resolution.target : undefined
}

export function summarizeProject(files: readonly SourceFile[], manifests: readonly LocatedManifest[],
  references: readonly OtherReference[], resolveModule: ResolveModule): ProjectSummary {
  const technologies = new Map<string, Technology>()
  const entries: Entry[] = []
  const diagnostics: Diagnostic[] = []

  function observe(name: string, basis: Technology['basis'], file: Path, line: number): void {
    const key = JSON.stringify([name, basis, file, line])
    technologies.set(key, { name, basis, at: { file, line } })
  }

  for (const manifest of manifests) {
    for (const { name, line } of manifest.dependencies) observe(name, 'declared', manifest.file, line)
    if (!manifest.main) continue
    const { path, line } = manifest.main
    const target = declaredTarget(manifest.file, path, resolveModule)
    if (target) {
      entries.push({ file: target, confidence: 'confirmed', reason: 'Campo main de package.json', at: { file: manifest.file, line } })
    } else {
      diagnostics.push({ code: 'ENTRY_TARGET_UNRESOLVED', file: manifest.file, line })
    }
  }

  for (const reference of references) {
    if (reference.category !== 'external' || !reference.name) continue
    const name = packageNameFor(reference.name)
    if (name) observe(name, 'imported', reference.source, reference.line)
  }

  if (entries.length === 0) {
    for (const file of files) {
      if (file.status === 'analyzed' && conventionalEntry.test(file.path)) {
        entries.push({ file: file.path, confidence: 'inferred', reason: 'Nombre convencional del archivo', at: { file: file.path, line: 1 } })
      }
    }
  }
  if (entries.length === 0) diagnostics.push({ code: 'ENTRY_UNKNOWN' })

  return {
    technologies: [...technologies.values()].sort((left, right) => comparePaths(left.name, right.name)
      || comparePaths(left.basis, right.basis) || comparePaths(left.at.file, right.at.file) || left.at.line - right.at.line),
    entries: entries.sort((left, right) => comparePaths(left.file, right.file)
      || comparePaths(left.at.file, right.at.file) || left.at.line - right.at.line),
    diagnostics
  }
}
