const compare = (left: string, right: string) => left < right ? -1 : left > right ? 1 : 0

export function comparePaths(left: string, right: string): number {
  return compare(left.toLowerCase(), right.toLowerCase()) || compare(left, right)
}
