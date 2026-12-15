import type { Evidence } from '../../domain/graph.ts'
import type { SourceKind } from '../../domain/source-kind.ts'

export type { SourceKind } from '../../domain/source-kind.ts'

export interface SourceReference extends Evidence {
  /** Nombre literal del módulo. Una expresión calculada conserva solo su posición. */
  specifier?: string
}

export type SourceDiagnostic =
  | { code: 'SYNTAX_ERROR'; line?: number; column?: number }
  | { code: 'UNSUPPORTED_SCRIPT'; line: number; column: number }
  | { code: 'ANALYSIS_FAILED' }

export type SourceAnalysis =
  | { status: 'unsupported' }
  | { status: 'analyzed'; kind: SourceKind; references: readonly SourceReference[]; diagnostics: readonly [] }
  | { status: 'failed'; kind: SourceKind; references: readonly []; diagnostics: readonly SourceDiagnostic[] }

export interface SourceAnalyzer {
  supports(file: string): boolean
  analyze(file: string, text: string): SourceAnalysis
}
