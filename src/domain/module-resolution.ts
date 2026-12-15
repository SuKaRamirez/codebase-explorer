import type { Path } from './graph.ts'
import { packageNameFor } from './package-name.ts'
import { comparePaths } from './path-order.ts'
import { repositoryExclusion } from './repository-exclusions.ts'
import { sourceKindFor } from './source-kind.ts'

type UnresolvedCode = 'UNRESOLVED' | 'CALCULATED_SPECIFIER' | 'UNCONFIGURED_ALIAS' | 'REFERENCE_OUT_OF_SCOPE'
  | 'AMBIGUOUS_MODULE' | 'UNSUPPORTED_TARGET'

type Resolution =
  | { category: 'internal'; target: Path }
  | { category: 'native' | 'external'; name: string }
  | { category: 'unresolved'; code: UnresolvedCode; name?: string; candidates?: readonly Path[] }

const relativeName = /^\.{1,2}(?:\/[.\p{L}\p{N}_@+-]+)*\/?$/u
const relativeSpecifier = /^\.{1,2}(?:\/|$)/

function normalizeRelative(source: Path, specifier: string): Path | undefined {
  const segments = source.split('/').slice(0, -1)
  for (const segment of specifier.split('/')) {
    if (segment === '..') {
      if (segments.length === 0) return undefined
      segments.pop()
    } else if (segment && segment !== '.') {
      segments.push(segment)
    }
  }
  return segments.join('/')
}

export function createModuleResolver(inventory: Iterable<Path>, isNativeModule: (name: string) => boolean) {
  const files = new Set(inventory)
  const extensions = new Map<Path, Path[]>()
  for (const file of files) {
    const kind = sourceKindFor(file)
    if (!kind) continue
    const stem = file.slice(0, -(kind.length + 1))
    const candidates = extensions.get(stem) ?? []
    candidates.push(file)
    extensions.set(stem, candidates)
  }

  return function resolveModule(source: Path, specifier: string | undefined): Resolution {
    if (specifier === undefined) return { category: 'unresolved', code: 'CALCULATED_SPECIFIER' }
    if (specifier.startsWith('/') || specifier.includes('\\') || /^[a-z]:/i.test(specifier)) {
      return { category: 'unresolved', code: 'REFERENCE_OUT_OF_SCOPE' }
    }
    if (isNativeModule(specifier)) return { category: 'native', name: specifier }

    const segments = specifier.split('/')
    if (!relativeSpecifier.test(specifier)) {
      if (/^(?:@\/|#|~\/|\$)/.test(specifier)) return { category: 'unresolved', code: 'UNCONFIGURED_ALIAS' }
      if (packageNameFor(specifier)) return { category: 'external', name: specifier }
      return { category: 'unresolved', code: 'UNRESOLVED' }
    }

    const target = normalizeRelative(source, specifier)
    if (target === undefined) return { category: 'unresolved', code: 'REFERENCE_OUT_OF_SCOPE' }
    if (segments.some(repositoryExclusion) || specifier.includes('\0')) return { category: 'unresolved', code: 'UNRESOLVED' }

    const directoryOnly = /(?:\/|(?:^|\/)\.{1,2})$/.test(specifier)
    const name = relativeName.test(specifier) ? { name: specifier } : {}
    if (!directoryOnly && files.has(target)) {
      return sourceKindFor(target) ? { category: 'internal', target } : { category: 'unresolved', code: 'UNSUPPORTED_TARGET', ...name }
    }

    const index = target ? `${target}/index` : 'index'
    const candidates = (directoryOnly ? undefined : extensions.get(target)) ?? extensions.get(index) ?? []
    if (candidates.length === 1) return { category: 'internal', target: candidates[0] }

    if (candidates.length > 1) {
      return { category: 'unresolved', code: 'AMBIGUOUS_MODULE', ...name, candidates: [...candidates].sort(comparePaths) }
    }
    return { category: 'unresolved', code: 'UNRESOLVED', ...name }
  }
}
