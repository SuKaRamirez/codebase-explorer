const sourceKinds = ['js', 'ts', 'vue'] as const

export type SourceKind = typeof sourceKinds[number]

export function sourceKindFor(file: string): SourceKind | undefined {
  const name = file.toLowerCase()
  return sourceKinds.find(kind => name.endsWith(`.${kind}`))
}
