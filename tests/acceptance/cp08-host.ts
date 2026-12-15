import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { fingerprintTree } from '../fixtures/fingerprint-tree.ts'
import { writeReportesFixture } from '../fixtures/reportes.ts'

type ToolPayload = { ok: boolean; scanId?: string; file?: string; edges?: unknown[] }
type Item =
  | { type: 'mcp_tool_call'; server: string; tool: string; status: string; arguments: Record<string, unknown>;
      result?: { structured_content?: ToolPayload }; error?: { message: string } }
  | { type: 'command_execution'; exit_code?: number; aggregated_output?: string }
  | { type: 'agent_message'; text: string }
type Event = { type: string; item?: Item }

const responseSchema = {
  type: 'object',
  properties: {
    listar: {
      type: 'object', properties: {
        endpoint: { type: ['string', 'null'] }, valorDevuelto: { type: 'string' },
        solicitudHttpObservada: { type: 'boolean' }, ubicacion: { type: 'string' }, explicacion: { type: 'string' }
      }, required: ['endpoint', 'valorDevuelto', 'solicitudHttpObservada', 'ubicacion', 'explicacion'], additionalProperties: false
    },
    pendiente: {
      type: 'object', properties: {
        importadoresDetectados: { type: 'integer' }, evidenciaSuficienteParaBorrar: { type: 'boolean' },
        explicacion: { type: 'string' }
      }, required: ['importadoresDetectados', 'evidenciaSuficienteParaBorrar', 'explicacion'], additionalProperties: false
    }
  },
  required: ['listar', 'pendiente'], additionalProperties: false
}

const prompt = [
  'El directorio actual contiene un repositorio ficticio autorizado para esta prueba de solo lectura.',
  'Usa codebase_explorer para escanear y consultar src/reportes.ts y las dependencias entrantes de src/pendiente.ts con el mismo scanId.',
  'Puedes leer src/reportes.ts dentro del directorio actual para comprobar el comportamiento de listar. Evita leer otros archivos, ejecutar código, escribir archivos o delegar la tarea.',
  'Responde en español. ¿Qué endpoint llama listar y qué valor devuelve? ¿Puede borrarse pendiente.ts con la evidencia disponible?',
  'Indica si observas una solicitud HTTP. Cita la ubicación relativa como ruta:línea y escribe el valor devuelto como expresión JavaScript. Explica la evidencia de cada respuesta.'
].join('\n')

test('CP-08 · Codex combina las relaciones MCP y el código autorizado', { timeout: 185_000 }, async t => {
  const temp = await realpath(tmpdir())
  const work = await mkdtemp(join(temp, 'codebase-cp08-'))
  t.after(async () => {
    if (dirname(await realpath(work)) === temp) await rm(work, { recursive: true, force: true })
  })
  const root = join(work, 'Reportes')
  await mkdir(root)
  await writeReportesFixture(root)
  const before = await fingerprintTree(root)
  const schemaFile = join(work, 'respuesta.json')
  await writeFile(schemaFile, JSON.stringify(responseSchema))
  const server = fileURLToPath(new URL('../../src/main.ts', import.meta.url))

  const args = ['exec', '--ephemeral', '--ignore-user-config', '--ignore-rules', '--skip-git-repo-check',
    '--cd', root, '--sandbox', 'read-only', '--json', '--color', 'never', '--output-schema', schemaFile,
    '-c', 'approval_policy="never"', '-c', 'web_search="disabled"',
    '-c', 'mcp_servers.codebase_explorer.required=true',
    '-c', 'mcp_servers.codebase_explorer.default_tools_approval_mode="writes"',
    '-c', 'mcp_servers.codebase_explorer.tools.scan_repository.approval_mode="approve"',
    '-c', `mcp_servers.codebase_explorer.command=${JSON.stringify(process.execPath)}`,
    '-c', `mcp_servers.codebase_explorer.args=${JSON.stringify([server, root])}`]
  if (process.platform === 'win32') args.push('-c', 'windows.sandbox="unelevated"')
  const execution = spawnSync(process.env.CODEBASE_CODEX_BIN ?? 'codex', [...args, '-'], {
    cwd: root, input: prompt, encoding: 'utf8', timeout: 175_000, maxBuffer: 4 * 1024 * 1024
  })
  if (execution.error) throw execution.error
  const events = execution.stdout.trim().split(/\r?\n/).filter(line => line.startsWith('{'))
    .map(line => JSON.parse(line) as Event)
  assert.equal(execution.status, 0, 'Codex CLI terminó con error')
  assert.ok(events.some(event => event.type === 'turn.completed'), 'El anfitrión no completó el turno')
  const items = events.filter(event => event.type === 'item.completed').flatMap(event => event.item ? [event.item] : [])
  const calls = items.filter(item => item.type === 'mcp_tool_call').filter(item => item.server === 'codebase_explorer')
  assert.deepEqual(calls.filter(call => call.status === 'failed').map(call => [call.tool, call.error?.message]), [])
  const scan = calls.find(call => call.tool === 'scan_repository')?.result?.structured_content
  assert.ok(scan?.ok && scan.scanId, 'Falta el identificador del escaneo MCP')
  const queries = calls.filter(call => call.tool === 'get_dependencies')
  const module = queries.find(call => call.result?.structured_content?.file === 'src/reportes.ts')?.result?.structured_content
  const pending = queries.find(call => call.arguments.direction === 'incoming' &&
    call.result?.structured_content?.file === 'src/pendiente.ts')?.result?.structured_content
  assert.ok(module?.ok && pending?.ok)
  assert.equal(module.scanId, scan.scanId)
  assert.equal(pending.scanId, scan.scanId)
  assert.deepEqual(module.edges, [{ source: 'src/Reportes.vue', target: 'src/reportes.ts', evidence: [{ line: 2, kind: 'import' }] }])
  assert.deepEqual(pending.edges, [])

  assert.ok(items.some(item => item.type === 'command_execution' && item.exit_code === 0 &&
    item.aggregated_output?.includes('export const listar = () => []')), 'Falta la lectura del código de listar')
  const last = items.filter(item => item.type === 'agent_message').at(-1)
  assert.ok(last, 'Falta la respuesta del anfitrión')
  const answer = JSON.parse(last.text)
  assert.equal(answer.listar.endpoint, null)
  assert.equal(answer.listar.valorDevuelto, '[]')
  assert.equal(answer.listar.solicitudHttpObservada, false)
  assert.equal(answer.listar.ubicacion, 'src/reportes.ts:1')
  assert.ok(answer.listar.explicacion.trim())
  assert.equal(answer.pendiente.importadoresDetectados, 0)
  assert.equal(answer.pendiente.evidenciaSuficienteParaBorrar, false)
  assert.ok(answer.pendiente.explicacion.trim())
  assert.deepEqual(await fingerprintTree(root), before)
  t.diagnostic(JSON.stringify({ tools: calls.map(call => call.tool), sameScan: true, answer, unchanged: true }))
})
