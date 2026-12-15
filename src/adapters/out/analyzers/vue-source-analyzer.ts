import { parse, parseCache, type SFCParseResult } from '@vue/compiler-sfc'
import { sourceKindFor } from '../../../domain/source-kind.ts'
import type {
  SourceAnalysis,
  SourceAnalyzer,
  SourceDiagnostic,
  SourceReference
} from '../../../application/ports/source-analyzer.ts'

type Position = Pick<SourceReference, 'line' | 'column'>

function parseComponent(text: string): SFCParseResult {
  const result = parse(text, {
    sourceMap: false,
    ignoreEmpty: false,
    templateParseOptions: { prefixIdentifiers: false }
  })
  // El resultado de Vue incluye el texto completo. Libera solo esta entrada de su caché.
  for (const [key, cached] of parseCache) {
    if (cached === result) {
      parseCache.delete(key)
      break
    }
  }
  return result
}

function positionAt(text: string, offset: number): Position {
  const lines = text.slice(0, offset).split(/\r\n|[\r\n\u2028\u2029]/)
  return { line: lines.length, column: lines[lines.length - 1].length + 1 }
}

function inComponent(start: Position, relative: Position): Position {
  return {
    line: start.line + relative.line - 1,
    column: relative.line === 1 ? start.column + relative.column - 1 : relative.column
  }
}

export class VueSourceAnalyzer implements SourceAnalyzer {
  readonly #scripts: SourceAnalyzer

  constructor(scripts: SourceAnalyzer) {
    this.#scripts = scripts
  }

  supports(file: string): boolean {
    return sourceKindFor(file) === 'vue'
  }

  analyze(file: string, text: string): SourceAnalysis {
    if (!this.supports(file)) return { status: 'unsupported' }

    try {
      const { descriptor, errors } = parseComponent(text)
      if (errors.length > 0) {
        return {
          status: 'failed', kind: 'vue', references: [],
          diagnostics: errors.map(error => {
            const start = 'loc' in error ? error.loc?.start : undefined
            return start ? { code: 'SYNTAX_ERROR', ...positionAt(text, start.offset) } : { code: 'SYNTAX_ERROR' }
          })
        }
      }

      const blocks = [descriptor.script, descriptor.scriptSetup]
        .filter(block => block !== null)
        .sort((left, right) => left.loc.start.offset - right.loc.start.offset)
      const references: SourceReference[] = []
      const diagnostics: SourceDiagnostic[] = []

      for (const block of blocks) {
        const start = positionAt(text, block.loc.start.offset)
        const language = block.attrs.lang ?? 'js'
        if (Object.hasOwn(block.attrs, 'src') || (language !== 'js' && language !== 'ts')) {
          diagnostics.push({ code: 'UNSUPPORTED_SCRIPT', ...start })
          continue
        }

        const result = this.#scripts.analyze(`script.${language}`, block.content)
        if (result.status === 'unsupported') {
          diagnostics.push({ code: 'ANALYSIS_FAILED' })
          continue
        }
        for (const reference of result.references) {
          references.push({ ...reference, ...inComponent(start, reference) })
        }
        for (const diagnostic of result.diagnostics) {
          diagnostics.push('line' in diagnostic && diagnostic.line !== undefined && diagnostic.column !== undefined
            ? { ...diagnostic, ...inComponent(start, { line: diagnostic.line, column: diagnostic.column }) }
            : diagnostic)
        }
      }

      if (diagnostics.length > 0) return { status: 'failed', kind: 'vue', references: [], diagnostics }
      return { status: 'analyzed', kind: 'vue', references, diagnostics: [] }
    } catch {
      return { status: 'failed', kind: 'vue', references: [], diagnostics: [{ code: 'ANALYSIS_FAILED' }] }
    }
  }
}
