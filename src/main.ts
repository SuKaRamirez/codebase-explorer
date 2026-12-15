import { randomUUID } from 'node:crypto'
import { isBuiltin } from 'node:module'
import { resolve } from 'node:path'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { createMcpServer } from './adapters/in/mcp/server.ts'
import { JsonManifestReader } from './adapters/out/analyzers/json-manifest-reader.ts'
import { TypeScriptSourceAnalyzer } from './adapters/out/analyzers/typescript-source-analyzer.ts'
import { VueSourceAnalyzer } from './adapters/out/analyzers/vue-source-analyzer.ts'
import { NodeRepositoryReader } from './adapters/out/filesystem/node-repository-reader.ts'
import { MemorySnapshotStore } from './adapters/out/memory/memory-snapshot-store.ts'
import { MermaidDiagramRenderer } from './adapters/out/mermaid/mermaid-diagram-renderer.ts'
import { createRepositorySession } from './application/use-cases/repository-session.ts'

function report(code: string): void {
  process.stderr.write(`${code}\n`)
}

async function start(args: readonly string[]): Promise<void> {
  if (args.length !== 1 || !args[0].trim()) {
    report('INVALID_ARGUMENT')
    process.exitCode = 1
    return
  }

  const authorizedRoot = resolve(args[0])
  const scripts = new TypeScriptSourceAnalyzer()
  const session = createRepositorySession({
    store: new MemorySnapshotStore(),
    diagramRenderer: new MermaidDiagramRenderer(),
    openReader: path => NodeRepositoryReader.create(authorizedRoot, path),
    repositoryId: randomUUID(),
    manifestReader: new JsonManifestReader(),
    analyzers: [scripts, new VueSourceAnalyzer(scripts)],
    isNativeModule: isBuiltin
  })

  const server = createMcpServer(session, report)
  await server.connect(new StdioServerTransport())
}

try {
  await start(process.argv.slice(2))
} catch {
  report('INTERNAL_ERROR')
  process.exitCode = 1
}
