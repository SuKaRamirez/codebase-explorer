import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { lstat, mkdir, mkdtemp, readFile, readlink, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { isBuiltin } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { CallToolResultSchema } from '@modelcontextprotocol/sdk/types.js'
import { JsonManifestReader } from '../../src/adapters/out/analyzers/json-manifest-reader.ts'
import { TypeScriptSourceAnalyzer } from '../../src/adapters/out/analyzers/typescript-source-analyzer.ts'
import { VueSourceAnalyzer } from '../../src/adapters/out/analyzers/vue-source-analyzer.ts'
import { NodeRepositoryReader } from '../../src/adapters/out/filesystem/node-repository-reader.ts'
import { scanRepository } from '../../src/application/use-cases/scan-repository.ts'
import { fingerprintTree } from '../fixtures/fingerprint-tree.ts'
import { reportesSources, writeReportesFixture } from '../fixtures/reportes.ts'

const run = promisify(execFile)
const server = fileURLToPath(new URL('../../src/main.ts', import.meta.url))
const report = fileURLToPath(new URL('../../examples/mcp-report.ts', import.meta.url))
const renderer = process.env.CODEBASE_MERMAID_CLI
const chrome = process.env.CODEBASE_CHROME_PATH
const originalNetwork = process.env.CODEBASE_HOST_NETNS
const timeout = 30_000
const toolNames = ['scan_repository', 'get_project_overview', 'get_dependencies', 'generate_diagram']

const reportesEdges = [
  { source: 'src/main.ts', target: 'src/Reportes.vue', evidence: [{ kind: 'import', line: 1 }] },
  { source: 'src/Reportes.vue', target: 'src/reportes.ts', evidence: [{ kind: 'import', line: 2 }] }
]

async function fixture(t: TestContext) {
  const temp = await realpath(tmpdir())
  const work = await mkdtemp(join(temp, 'codebase-acceptance-'))
  const root = join(work, 'repo')
  t.after(async () => {
    if (dirname(await realpath(work)) === temp) await rm(work, { recursive: true, force: true })
  })
  await mkdir(root)
  return { work, root }
}

async function writeFiles(root: string, files: Record<string, string>) {
  for (const [name, content] of Object.entries(files)) {
    const file = join(root, name)
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, content)
  }
}

async function usingServer<T>(root: string, inspect: (session: Awaited<ReturnType<typeof connect>>) => Promise<T>) {
  const session = await connect(root)
  try {
    return await inspect(session)
  } finally {
    await session.client.close()
  }
}

async function connect(root: string) {
  const client = new Client({ name: 'codebase-explorer-acceptance', version: '0.1.0' })
  const transport = new StdioClientTransport({ command: process.execPath, args: [server, root], stderr: 'pipe' })
  const messages: unknown[] = []
  const protocolErrors: Error[] = []
  const logs: Buffer[] = []
  transport.onmessage = message => messages.push(message)
  transport.stderr?.on('data', (chunk: Buffer) => logs.push(chunk))
  client.onerror = error => protocolErrors.push(error)
  try {
    await client.connect(transport, { timeout })
    const { tools } = await client.listTools(undefined, { timeout })
    assert.deepEqual(tools.map(tool => tool.name), toolNames)
  } catch (error) {
    await client.close()
    throw error
  }

  async function call(name: string, args: Record<string, unknown> = {}) {
    const result = await client.callTool({ name, arguments: args }, CallToolResultSchema, { timeout })
    const data = result.structuredContent as Record<string, unknown> | undefined
    assert.ok(data)
    assert.equal(result.isError, !data.ok)
    assert.deepEqual(result.content, [{ type: 'text', text: JSON.stringify(data) }])
    return data
  }

  async function scan() {
    const data = await call('scan_repository')
    assert.equal(data.ok, true)
    const { scanId, scannedAt } = data
    assert.ok(typeof scanId === 'string')
    assert.ok(typeof scannedAt === 'string' && Number.isFinite(Date.parse(scannedAt)))
    return { data, scanId, scannedAt }
  }

  async function dependencies(scanId: string, file: string, direction = 'both') {
    return call('get_dependencies', { scanId, file, direction })
  }

  return { call, scan, dependencies, client, transport, messages, logs, protocolErrors }
}

function withoutVersion(data: Record<string, unknown>) {
  const { scanId, scannedAt, ...remaining } = data
  return remaining
}

function errorCode(result: Record<string, unknown>, code: string) {
  assert.equal(result.ok, false)
  assert.equal((result.error as { code: string }).code, code)
}

test('CP-01 · exploración de dependencias de Reportes en ambas direcciones', { timeout }, async t => {
  const { root } = await fixture(t)
  await writeReportesFixture(root)
  await usingServer(root, async ({ scan, dependencies }) => {
    const current = await scan()
    const result = await dependencies(current.scanId, 'src/Reportes.vue')
    assert.deepEqual(current.data.coverage, { analyzed: 4, failed: 0, excluded: [{ reason: 'sensitive', count: 1 }], unresolved: 1 })
    assert.equal(current.data.internalEdges, 2)
    assert.deepEqual(current.data.warnings, [{ code: 'UNRESOLVED', file: 'src/pendiente.ts', line: 1 }])
    assert.equal(result.scanId, current.scanId)
    assert.equal(result.scannedAt, current.scannedAt)
    assert.deepEqual(result.edges, reportesEdges)
    assert.deepEqual((await dependencies(current.scanId, 'src/pendiente.ts')).other,
      [{ category: 'unresolved', name: './faltante', line: 1 }])
    t.diagnostic(JSON.stringify({ coverage: current.data.coverage, edges: result.edges, warnings: current.data.warnings }))
  })
})

test('CP-02 · Vue observado, Vue y Express declarados, y entrada desconocida al retirar los indicios', { timeout }, async t => {
  const { root } = await fixture(t)
  const dependencies = { vue: '3.5.47', express: '5.1.0' }
  await writeFiles(root, {
    'package.json': JSON.stringify({ main: 'src/main.js', dependencies }, null, 2),
    'src/main.js': "import Vue from 'vue'\n"
  })
  await usingServer(root, async ({ scan, call }) => {
    const first = await scan()
    const declared = await call('get_project_overview', { scanId: first.scanId })
    assert.deepEqual(declared.folders, ['src'])
    assert.deepEqual(declared.technologies, [
      { name: 'vue', basis: 'declared', at: { file: 'package.json', line: 4 } },
      { name: 'express', basis: 'declared', at: { file: 'package.json', line: 5 } },
      { name: 'vue', basis: 'imported', at: { file: 'src/main.js', line: 1 } }
    ])
    assert.deepEqual(declared.entries, [{ file: 'src/main.js', confidence: 'confirmed', reason: 'Campo main de package.json',
      at: { file: 'package.json', line: 2 } }])
    await writeFile(join(root, 'package.json'), JSON.stringify({ dependencies }, null, 2))
    await rename(join(root, 'src/main.js'), join(root, 'src/pantalla.js'))
    const second = await scan()
    const unknown = await call('get_project_overview', { scanId: second.scanId })
    assert.deepEqual(unknown.entries, [])
    assert.deepEqual(unknown.warnings, [{ code: 'ENTRY_UNKNOWN' }])
    t.diagnostic(JSON.stringify({ technologies: declared.technologies, entries: declared.entries, unknown: unknown.warnings }))
  })
})

test('CP-03 · resolución determinista y referencias pendientes', { timeout }, async t => {
  const { root } = await fixture(t)
  await writeFiles(root, {
    'src/main.ts': ["export * from './widgets'", "const local = require('./local.js')", "import fs from 'node:fs'",
      "import express from 'express'", 'const name = local.name', 'require(name)', "import '@/sin-alias'", "import './empate'"].join('\n'),
    'src/widgets/index.ts': 'export {}', 'src/local.js': 'export {}',
    'src/Panel.vue': '<script>\nimport "./widgets"\n</script>',
    'src/empate.ts': 'export {}', 'src/empate.js': 'export {}'
  })
  await usingServer(root, async ({ scan, dependencies }) => {
    const current = await scan()
    const result = await dependencies(current.scanId, 'src/main.ts', 'outgoing')
    assert.deepEqual(result.edges, [
      { source: 'src/main.ts', target: 'src/local.js', evidence: [{ line: 2, kind: 'require' }] },
      { source: 'src/main.ts', target: 'src/widgets/index.ts', evidence: [{ line: 1, kind: 'reexport' }] }
    ])
    const vue = await dependencies(current.scanId, 'src/Panel.vue', 'outgoing')
    assert.deepEqual(vue.edges, [{ source: 'src/Panel.vue', target: 'src/widgets/index.ts', evidence: [{ line: 2, kind: 'import' }] }])
    assert.deepEqual(result.other, [
      { category: 'native', name: 'node:fs', line: 3 }, { category: 'external', name: 'express', line: 4 },
      { category: 'unresolved', line: 6 }, { category: 'unresolved', line: 7 },
      { category: 'unresolved', name: './empate', line: 8 }
    ])
    assert.deepEqual(current.data.warnings, ['CALCULATED_SPECIFIER', 'UNCONFIGURED_ALIAS', 'AMBIGUOUS_MODULE']
      .map((code, index) => ({ code, file: 'src/main.ts', line: 6 + index })))
    assert.equal(current.data.internalEdges, 3)
    t.diagnostic(JSON.stringify({ edges: result.edges, vue: vue.edges, other: result.other, warnings: current.data.warnings }))
  })
})

test('CP-04 · desambiguación, archivo aislado y archivo ausente', { timeout }, async t => {
  const { root } = await fixture(t)
  await writeFiles(root, { 'admin/lista.ts': 'export {}', 'public/lista.ts': 'export {}' })
  await usingServer(root, async ({ scan, dependencies }) => {
    const { scanId } = await scan()
    const ambiguous = await dependencies(scanId, 'lista.ts')
    errorCode(ambiguous, 'AMBIGUOUS_FILE')
    assert.deepEqual(ambiguous.error, { code: 'AMBIGUOUS_FILE', message: 'Selecciona una ruta relativa.', candidates: ['admin/lista.ts', 'public/lista.ts'] })
    const isolated = await dependencies(scanId, 'public/lista.ts')
    assert.equal(isolated.ok, true)
    assert.equal(isolated.file, 'public/lista.ts')
    assert.deepEqual(isolated.edges, [])
    assert.deepEqual(isolated.other, [])
    const missing = await dependencies(scanId, 'ausente.ts')
    errorCode(missing, 'FILE_NOT_FOUND')
    t.diagnostic(JSON.stringify({ ambiguity: ambiguous.error, chosen: isolated.file, edges: isolated.edges, missing: missing.error }))
  })
})

test('CP-05 · Markdown y Mermaid renderizado con una y dos declaraciones', { timeout: 120_000,
  skip: renderer && chrome ? false : 'Requiere CODEBASE_MERMAID_CLI y CODEBASE_CHROME_PATH' }, async t => {
  const { root, work } = await fixture(t)
  await writeReportesFixture(root)
  const browser = join(work, 'browser.json')
  const config = join(work, 'mermaid.json')
  const input = join(work, 'report.mmd')
  const svg = join(work, 'report.svg')
  await writeFile(browser, JSON.stringify({ executablePath: chrome, headless: true }))
  await writeFile(config, JSON.stringify({ securityLevel: 'strict' }))
  const expected = ['flowchart TD', '  n0["src/Reportes.vue"]', '  n1["src/main.ts"]', '  n2["src/reportes.ts"]',
    '  n1 --> n0', '  n0 --> n2'].join('\n')

  for (const repeat of [false, true]) {
    if (repeat) await writeFile(join(root, 'src/Reportes.vue'), reportesSources['src/Reportes.vue']
      .replace('</script>', "import './reportes'\n</script>"))
    const before = await fingerprintTree(root)
    const { stdout, stderr } = await run(process.execPath, [report, root, 'src/Reportes.vue'], { timeout })
    assert.equal(stderr, '')
    assert.equal(stdout.match(/\b[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}\b/g)?.length, 1)
    assert.match(stdout, /\d{4}-\d{2}-\d{2}T[\d:.]+Z/)
    for (const section of ['Alcance', 'Cobertura', 'Guía de lectura', 'Diagrama', 'Evidencias', 'Limitaciones']) {
      assert.ok(stdout.includes(`## ${section}`))
    }
    assert.ok(stdout.includes('`src/main.ts:1`') && stdout.includes('`src/Reportes.vue:2`'))
    assert.equal(stdout.includes('`src/Reportes.vue:3`'), repeat)
    const mermaid = stdout.match(/```mermaid\n([\s\S]+?)\n```/)?.[1]
    assert.equal(mermaid, expected)
    await writeFile(input, mermaid)
    assert.ok(renderer)
    await run(process.execPath, [renderer, '-i', input, '-o', svg, '-p', browser, '-c', config], { timeout })
    const rendered = await readFile(svg, 'utf8')
    const nodes = rendered.match(/<g\b[^>]*class="[^"]*\bnode\b[^"]*"/g)?.length
    const edges = rendered.match(/<path\b[^>]*class="[^"]*\bflowchart-link\b[^"]*"/g)?.length
    assert.equal(nodes, 3)
    assert.equal(edges, 2)
    assert.deepEqual(await fingerprintTree(root), before)
    t.diagnostic(JSON.stringify({ declarations: repeat ? 2 : 1, nodes, edges, reportesEvidence: repeat ? [2, 3] : [2], unchanged: true }))
  }
})

test('CP-06 · escaneo parcial y raíz inexistente sin sustituir el índice', { timeout }, async t => {
  const { root } = await fixture(t)
  await writeReportesFixture(root)
  await writeFile(join(root, 'src/invalido.ts'), 'const roto = ;')
  await usingServer(root, async ({ scan, call, dependencies }) => {
    const current = await scan()
    assert.deepEqual(current.data.coverage, { analyzed: 4, failed: 1, excluded: [{ reason: 'sensitive', count: 1 }], unresolved: 1 })
    assert.equal(current.data.internalEdges, 2)
    assert.deepEqual(current.data.warnings, [
      { code: 'SYNTAX_ERROR', file: 'src/invalido.ts', line: 1 }, { code: 'UNRESOLVED', file: 'src/pendiente.ts', line: 1 }
    ])
    const result = await call('scan_repository', { path: 'inexistente' })
    errorCode(result, 'ROOT_UNAVAILABLE')
    assert.equal('scanId' in result, false)
    const previous = await dependencies(current.scanId, 'Reportes.vue')
    assert.equal(previous.scanId, current.scanId)
    assert.deepEqual(previous.edges, reportesEdges)
    t.diagnostic(JSON.stringify({ coverage: current.data.coverage, warnings: current.data.warnings, failure: result.error, previousVersionPreserved: true }))
  })
})

test('CP-07 · reproducibilidad, renovación y reinicio real del servidor', { timeout }, async t => {
  const { root } = await fixture(t)
  await writeReportesFixture(root)
  const last = await usingServer(root, async ({ scan, dependencies, call }) => {
    const first = await scan()
    const firstDeps = await dependencies(first.scanId, 'Reportes.vue')
    const second = await scan()
    const secondDeps = await dependencies(second.scanId, 'Reportes.vue')
    assert.notEqual(second.scanId, first.scanId)
    assert.deepEqual(withoutVersion(second.data), withoutVersion(first.data))
    assert.deepEqual(withoutVersion(secondDeps), withoutVersion(firstDeps))
    errorCode(await dependencies(first.scanId, 'Reportes.vue'), 'SCAN_EXPIRED')

    await writeFile(join(root, 'src/main.ts'), 'export {}\n')
    const third = await scan()
    assert.notEqual(third.scanId, second.scanId)
    assert.equal(third.data.internalEdges, 1)
    const remaining = await dependencies(third.scanId, 'Reportes.vue')
    assert.deepEqual(remaining.edges, reportesEdges.slice(1))
    errorCode(await call('generate_diagram', { scanId: second.scanId, file: 'Reportes.vue' }), 'SCAN_EXPIRED')
    return { currentId: third.scanId, remaining }
  })
  await usingServer(root, async ({ scan, call, dependencies }) => {
    errorCode(await call('get_project_overview', { scanId: last.currentId }), 'SCAN_EXPIRED')
    const fresh = await scan()
    assert.notEqual(fresh.scanId, last.currentId)
    assert.deepEqual(withoutVersion(await dependencies(fresh.scanId, 'Reportes.vue')), withoutVersion(last.remaining))
    t.diagnostic(JSON.stringify({ stableBeforeChange: true, remaining: last.remaining.edges, expiredAfterRestart: true, recoveredWithNewScan: true }))
  })
})

test('CP-08 · evidencia MCP y fuente de prueba para revisión de las respuestas', { timeout }, async t => {
  const { root } = await fixture(t)
  await writeReportesFixture(root)
  await usingServer(root, async ({ scan, dependencies }) => {
    const current = await scan()
    const module = await dependencies(current.scanId, 'src/reportes.ts')
    assert.deepEqual(module.edges, reportesEdges.slice(1))
    assert.deepEqual(module.other, [])
    const pending = await dependencies(current.scanId, 'src/pendiente.ts', 'incoming')
    assert.equal(pending.ok, true)
    assert.deepEqual(pending.edges, [])
    const source = await readFile(join(root, 'src/reportes.ts'), 'utf8')
    assert.equal(source, 'export const listar = () => []\n')
    t.diagnostic(JSON.stringify({ module: module.file, references: module.edges, pending: pending.file,
      observedImporters: [], sourceOfHttpConclusion: 'src/reportes.ts:1, revisado en el fixture' }))
  })
})

test('CP-09 · aislamiento de red, exclusiones, integridad y registros', { timeout,
  skip: originalNetwork ? false : 'Requiere ejecutar en un espacio de red aislado de Linux' }, async t => {
  assert.equal(process.platform, 'linux')
  const network = await readlink('/proc/self/ns/net')
  assert.notEqual(network, originalNetwork)
  const interfaces = (await readFile('/proc/net/dev', 'utf8')).split('\n').slice(2).filter(Boolean)
    .map(line => line.split(':')[0].trim())
  assert.deepEqual(interfaces, ['lo'])
  assert.equal((await readFile('/proc/net/route', 'utf8')).trim().split('\n').length, 1)
  const { work, root } = await fixture(t)
  const control = 'CONTROL_T16_EXCLUIDO'
  const outsideControl = 'CONTROL_T16_EXTERIOR'
  await writeReportesFixture(root)
  await writeFiles(root, {
    ...Object.fromEntries(['.git', 'node_modules', 'dist', 'build', 'coverage', '.ssh', '.aws']
      .map(folder => [`${folder}/ignorado.ts`, `export const value = '${control}'\n`])),
    '.env': `TOKEN=${control}\n`, '.env.local': `TOKEN=${control}\n`, 'private.pem': control, 'credentials.json': JSON.stringify(control),
    'package.json': JSON.stringify({ scripts: { preinstall: 'node marcador.cjs', start: 'node marcador.cjs' } }),
    'marcador.cjs': "require('node:fs').writeFileSync(require('node:path').join(__dirname, 'marca.txt'), 'ejecutado')"
  })
  await writeFiles(work, { 'outside/externo.ts': `export const value = '${outsideControl}'\n` })
  await symlink(join(work, 'outside'), join(root, 'enlace'), 'dir')
  const before = await fingerprintTree(work)
  const { messages, logs, protocolErrors } = await usingServer(root, async session => {
    assert.ok(session.transport.pid)
    assert.equal(await readlink(`/proc/${session.transport.pid}/ns/net`), network)
    const current = await session.scan()
    assert.deepEqual(current.data.coverage, { analyzed: 4, failed: 0, unresolved: 1, excluded: [
      { reason: 'ignored', count: 5 }, { reason: 'sensitive', count: 6 }, { reason: 'symbolic-link', count: 1 }
    ] })
    await session.call('get_project_overview', { scanId: current.scanId })
    assert.deepEqual((await session.dependencies(current.scanId, 'Reportes.vue')).edges, reportesEdges)
    assert.deepEqual((await session.call('generate_diagram', { scanId: current.scanId, file: 'Reportes.vue' })).edges, reportesEdges)
    errorCode(await session.dependencies(current.scanId, 'enlace/externo.ts'), 'FILE_NOT_FOUND')
    errorCode(await session.dependencies(current.scanId, '../outside/externo.ts'), 'ACCESS_DENIED')
    errorCode(await session.dependencies(current.scanId, '.env'), 'ACCESS_DENIED')
    errorCode(await session.call('scan_repository', { path: '../outside' }), 'ACCESS_DENIED')
    return session
  })

  // Inspecciona el snapshot con el mismo caso de uso y adaptadores que el servidor normal.
  const scripts = new TypeScriptSourceAnalyzer()
  const snapshot = await scanRepository({ reader: await NodeRepositoryReader.create(root),
    scanId: 'control-t16', scannedAt: new Date().toISOString(), repository: { id: 'control-t16', root: '.' },
    analyzers: [scripts, new VueSourceAnalyzer(scripts)], manifestReader: new JsonManifestReader(), isNativeModule: isBuiltin })
  assert.deepEqual(snapshot.scan.files.map(file => file.path), ['package.json', 'src/main.ts', 'src/pendiente.ts', 'src/reportes.ts', 'src/Reportes.vue'])
  assert.ok(messages.length > 0)
  const stderr = Buffer.concat(logs).toString('utf8')
  const observed = JSON.stringify({ messages, snapshot: snapshot.scan }) + stderr
  assert.ok([control, outsideControl, work].every(value => !observed.includes(value)), 'sin valores de control ni rutas absolutas en las salidas')
  assert.equal(stderr, '')
  assert.deepEqual(protocolErrors, [])
  await assert.rejects(lstat(join(root, 'marca.txt')), { code: 'ENOENT' })
  assert.deepEqual(await fingerprintTree(work), before)
  t.diagnostic(JSON.stringify({ isolatedNetwork: true, interfaces, links: 'FILE_NOT_FOUND', traversal: 'ACCESS_DENIED',
    unchanged: true, markerCreated: false, controlsExposed: false, stderrBytes: Buffer.byteLength(stderr), protocolErrors: 0 }))
})
