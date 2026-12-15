import { repositoryExclusion } from './repository-exclusions.ts'

const packageSpecifier = /^((?:@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*)(?:\/[a-z0-9@._~-]+)*$/i

export function packageNameFor(specifier: string): string | undefined {
  const match = packageSpecifier.exec(specifier)
  if (!match) return undefined
  if (specifier.split('/').some(part => part === '.' || part === '..' || repositoryExclusion(part) === 'sensitive')) {
    return undefined
  }
  return match[1]
}
