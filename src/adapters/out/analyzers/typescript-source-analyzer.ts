import ts from 'typescript'
import { sourceKindFor } from '../../../domain/source-kind.ts'
import type {
  SourceAnalysis,
  SourceAnalyzer,
  SourceReference
} from '../../../application/ports/source-analyzer.ts'

function positionAt(source: ts.SourceFile, offset: number): { line: number; column: number } {
  const { line, character } = source.getLineAndCharacterOfPosition(offset)
  return { line: line + 1, column: character + 1 }
}

function syntaxErrors(source: ts.SourceFile): number[] {
  // El compilador solo conoce este archivo virtual y nunca consulta el disco.
  const host: ts.CompilerHost = {
    getSourceFile: file => file === source.fileName ? source : undefined,
    getDefaultLibFileName: () => '',
    getCurrentDirectory: () => '/',
    getCanonicalFileName: file => file,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => '\n',
    fileExists: file => file === source.fileName,
    readFile: file => file === source.fileName ? source.text : undefined,
    writeFile: () => { throw new Error('WRITE_NOT_SUPPORTED') }
  }
  const options: ts.CompilerOptions = { allowJs: true, noLib: true, noResolve: true, types: [] }
  const program = ts.createProgram([source.fileName], options, host)
  const offsets = program.getSyntacticDiagnostics(source).map(diagnostic => diagnostic.start)
  return [...new Set(offsets)].sort((left, right) => left - right)
}

function extractReferences(source: ts.SourceFile): SourceReference[] {
  const references: SourceReference[] = []

  function add(node: ts.Node, kind: SourceReference['kind'], expression?: ts.Expression): void {
    while (expression && ts.isParenthesizedExpression(expression)) expression = expression.expression
    const site = { kind, ...positionAt(source, node.getStart(source)) }
    references.push(expression && ts.isStringLiteralLike(expression)
      ? { ...site, specifier: expression.text }
      : site)
  }

  function visit(node: ts.Node): void {
    if (ts.isImportDeclaration(node)) {
      add(node, 'import', node.moduleSpecifier)
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      add(node, 'import', node.moduleReference.expression)
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
      add(node, 'reexport', node.moduleSpecifier)
    } else if (ts.isCallExpression(node) && node.arguments.length === 1 &&
      ts.isIdentifier(node.expression) && node.expression.text === 'require') {
      add(node, 'require', node.arguments[0])
    }
    ts.forEachChild(node, visit)
  }

  visit(source)
  return references
}

export class TypeScriptSourceAnalyzer implements SourceAnalyzer {
  supports(file: string): boolean {
    const kind = sourceKindFor(file)
    return kind === 'js' || kind === 'ts'
  }

  analyze(file: string, text: string): SourceAnalysis {
    const kind = sourceKindFor(file)
    if (kind !== 'js' && kind !== 'ts') return { status: 'unsupported' }

    try {
      const scriptKind = kind === 'js' ? ts.ScriptKind.JS : ts.ScriptKind.TS
      const source = ts.createSourceFile(`/source.${kind}`, text, ts.ScriptTarget.Latest, false, scriptKind)
      const errors = syntaxErrors(source)
      if (errors.length > 0) {
        return {
          status: 'failed', kind, references: [],
          diagnostics: errors.map(offset => ({ code: 'SYNTAX_ERROR', ...positionAt(source, offset) }))
        }
      }
      return { status: 'analyzed', kind, references: extractReferences(source), diagnostics: [] }
    } catch {
      return { status: 'failed', kind, references: [], diagnostics: [{ code: 'ANALYSIS_FAILED' }] }
    }
  }
}
