import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { createReport, ReportError, reportRequestOptions } from './report-client.ts'

async function main(args: string[]): Promise<void> {
  if (args.length !== 2 || args.some(arg => !arg.trim())) {
    throw new ReportError('INVALID_ARGUMENT', 'Uso: npm run report -- <raíz autorizada> <archivo relativo>')
  }
  const [root, file] = args
  const client = new Client({ name: 'codebase-explorer-report', version: '0.1.0' })
  const entrypoint = fileURLToPath(new URL('../src/main.ts', import.meta.url))
  const transport = new StdioClientTransport({ command: process.execPath, args: [entrypoint, root], stderr: 'ignore' })
  try {
    await client.connect(transport, reportRequestOptions)
    process.stdout.write(await createReport(client, file))
  } finally {
    await client.close()
  }
}

try {
  await main(process.argv.slice(2))
} catch (error) {
  const message = error instanceof ReportError ? error.message : 'MCP_ERROR · La comunicación con el servidor falló.'
  process.stderr.write(`${message}\n`)
  process.exitCode = 1
}
