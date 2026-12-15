import ts from 'typescript'
import { packageNameFor } from '../../../domain/package-name.ts'
import type { ManifestAnalysis, ManifestReader } from '../../../application/ports/manifest-reader.ts'

const dependencySections = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']

function propertiesOf(object: ts.ObjectLiteralExpression): Map<string, ts.PropertyAssignment> {
  const properties = new Map<string, ts.PropertyAssignment>()
  for (const property of object.properties) {
    if (ts.isPropertyAssignment(property) && ts.isStringLiteral(property.name)) {
      properties.set(property.name.text, property)
    }
  }
  return properties
}

export class JsonManifestReader implements ManifestReader {
  parse(text: string): ManifestAnalysis {
    const json = text.replace(/^\uFEFF/, '')
    try {
      // JSON.parse valida el formato estricto y el árbol de TypeScript conserva las posiciones.
      JSON.parse(json)
      const source = ts.parseJsonText('package.json', json)
      const root = source.statements[0]?.expression
      if (!root || !ts.isObjectLiteralExpression(root)) return { status: 'failed' }

      const lineOf = (property: ts.PropertyAssignment) => source.getLineAndCharacterOfPosition(property.name.getStart(source)).line + 1
      const top = propertiesOf(root)
      const dependencies: { name: string; line: number }[] = []
      for (const section of dependencySections) {
        const value = top.get(section)?.initializer
        if (!value || !ts.isObjectLiteralExpression(value)) continue
        for (const [name, property] of propertiesOf(value)) {
          if (packageNameFor(name) === name && ts.isStringLiteral(property.initializer)) {
            dependencies.push({ name, line: lineOf(property) })
          }
        }
      }

      const main = top.get('main')
      return main && ts.isStringLiteral(main.initializer)
        ? { status: 'analyzed', dependencies, main: { path: main.initializer.text, line: lineOf(main) } }
        : { status: 'analyzed', dependencies }
    } catch {
      return { status: 'failed' }
    }
  }
}
