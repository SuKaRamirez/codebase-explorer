import type { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { describe, expect, it, vi } from 'vitest'
import { createReport } from '../../examples/report-client.ts'

const toolNames = ['scan_repository', 'get_project_overview', 'get_dependencies', 'generate_diagram']

function fixture(stale: 'different-id' | 'different-date' | 'expired', staleEveryTime = false) {
  const tools = toolNames.map(name => ({ name, inputSchema: { type: 'object' as const }, outputSchema: { type: 'object' as const } }))
  const listTools = vi.fn<Client['listTools']>().mockResolvedValue({ tools })
  let scans = 0
  const callTool = vi.fn<Client['callTool']>(async ({ name }) => {
    if (name === 'scan_repository') scans++
    const version = `version-${scans}`
    const outdated = name === 'generate_diagram' && (scans === 1 || staleEveryTime)
    if (outdated && stale === 'expired') {
      return { content: [], isError: true, structuredContent: { ok: false, error: { code: 'SCAN_EXPIRED', message: 'Escaneo vencido.' } } }
    }
    const common = {
      ok: true,
      scanId: outdated && stale === 'different-id' ? 'version-externa' : version,
      scannedAt: outdated && stale === 'different-date' ? '2026-12-14T12:00:00Z' : '2026-12-14T13:00:00Z',
      truncated: false,
      warnings: [],
      coverage: { analyzed: 1, failed: 0, excluded: [], unresolved: 0 }
    }
    const payload = new Map([
      ['scan_repository', { root: '.', internalEdges: 0 }],
      ['get_project_overview', { folders: [`carpeta-${version}`], technologies: [], entries: [] }],
      ['get_dependencies', { file: 'main.ts', edges: [], other: [] }],
      ['generate_diagram', { file: 'main.ts', edges: [], mermaid: 'flowchart TD\n  n0["main.ts"]' }]
    ])
    return { content: [], structuredContent: { ...common, ...payload.get(name) } }
  })
  return { listTools, callTool }
}

describe('Consistencia de las respuestas MCP del informe', () => {
  it.each(['different-id', 'different-date', 'expired'] as const)('rehace todas las consultas una vez ante %s', async stale => {
    const client = fixture(stale)

    const markdown = await createReport(client, 'main.ts')

    expect(client.listTools).toHaveBeenCalledTimes(1)
    expect(client.callTool.mock.calls.map(([{ name, arguments: args }]) => [name, args?.scanId])).toEqual([
      ...toolNames.map((name, index) => [name, index ? 'version-1' : undefined]),
      ...toolNames.map((name, index) => [name, index ? 'version-2' : undefined])
    ])
    expect(markdown).toContain('Análisis `version-2`')
    expect(markdown).toContain('`carpeta-version-2`')
    expect(markdown).not.toContain('version-1')
  })

  it('falla después del segundo intento sin devolver Markdown de versiones mezcladas', async () => {
    const client = fixture('different-id', true)
    await expect(createReport(client, 'main.ts')).rejects.toMatchObject({ code: 'SCAN_EXPIRED' })
    expect(client.callTool).toHaveBeenCalledTimes(8)
  })

  it('detecta si falta una herramienta necesaria antes de escanear', async () => {
    const client = fixture('expired')
    client.listTools.mockResolvedValue({ tools: [] })
    await expect(createReport(client, 'main.ts')).rejects.toMatchObject({ code: 'MISSING_TOOL' })
    expect(client.callTool).not.toHaveBeenCalled()
  })
})
