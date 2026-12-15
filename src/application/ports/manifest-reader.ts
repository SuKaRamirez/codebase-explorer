import type { ManifestData } from '../../domain/project-summary.ts'

export type ManifestAnalysis = ({ status: 'analyzed' } & ManifestData) | { status: 'failed' }

export interface ManifestReader {
  parse(text: string): ManifestAnalysis
}
