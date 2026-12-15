const ignoredNames = new Set(['.git', 'node_modules', 'dist', 'build', 'coverage'])
const sensitiveNames = new Set([
  '.aws', '.ssh',
  '.git-credentials', '.netrc', '.npmrc', '.pypirc', 'credentials.json', 'service-account.json',
  'id_dsa', 'id_ecdsa', 'id_ed25519', 'id_rsa'
])
const keyExtension = /\.(?:key|pem|pfx|p12|ppk)$/

export function repositoryExclusion(segment: string): 'ignored' | 'sensitive' | undefined {
  const name = segment.toLowerCase()
  if (ignoredNames.has(name)) return 'ignored'
  if (sensitiveNames.has(name) || name.startsWith('.env') || keyExtension.test(name)) return 'sensitive'
}
