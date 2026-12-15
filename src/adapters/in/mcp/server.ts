import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { CallToolRequestSchema, ErrorCode, ListToolsRequestSchema, McpError, type CallToolResult, type ToolAnnotations } from '@modelcontextprotocol/sdk/types.js'
import { AjvJsonSchemaValidator } from '@modelcontextprotocol/sdk/validation/ajv'
import type { JsonSchemaType } from '@modelcontextprotocol/sdk/validation'
import contracts from '../../../../docs/MCP_SCHEMAS.json' with { type: 'json' }
import packageInfo from '../../../../package.json' with { type: 'json' }
import type { createRepositorySession } from '../../../application/use-cases/repository-session.ts'
import type { Direction } from '../../../domain/graph.ts'
import { projectResponse, toolError, type SessionToolResult, type ToolData } from './response.ts'

type Session = ReturnType<typeof createRepositorySession>
type FileQuery = { scanId: string; file: string; direction?: Direction }
interface ToolContract {
  name: string
  description: string
  annotations: ToolAnnotations
  inputSchema: JsonSchemaType
  outputSchema: JsonSchemaType
}

// El JSON versionado es la fuente de los contratos que compila el validador.
const definitions = contracts.tools as unknown as readonly ToolContract[]

export function createMcpServer(session: Session, report: (code: string) => void) {
  const validator = new AjvJsonSchemaValidator()

  function tool<T>(name: string, invoke: (args: T) => SessionToolResult | Promise<SessionToolResult>) {
    const contract = definitions.find(definition => definition.name === name)
    if (!contract || contract.inputSchema.type !== 'object' || contract.outputSchema.type !== 'object') {
      throw Error('INVALID_TOOL_SCHEMA')
    }
    const definition = { ...contract,
      inputSchema: { ...contract.inputSchema, type: 'object' as const },
      outputSchema: { ...contract.outputSchema, type: 'object' as const }
    }
    const validateInput = validator.getValidator<T>(definition.inputSchema)
    const validateOutput = validator.getValidator<ToolData>(definition.outputSchema)

    return {
      definition,
      async call(args: unknown): Promise<CallToolResult> {
        const checked = validateInput(args)
        let result: ToolData
        if (checked.valid) {
          try {
            result = projectResponse(await invoke(checked.data))
          } catch {
            report('INTERNAL_ERROR')
            result = toolError('INTERNAL_ERROR', 'La herramienta no pudo completar la solicitud.')
          }
        } else {
          result = toolError('INVALID_ARGUMENT', 'Revisa los argumentos según el esquema de la herramienta.')
        }

        let output = validateOutput(result)
        if (!output.valid) {
          report('INVALID_TOOL_OUTPUT')
          output = validateOutput(toolError('INTERNAL_ERROR', 'La herramienta no pudo preparar la respuesta.'))
          if (!output.valid) throw new McpError(ErrorCode.InternalError, 'No se pudo preparar la respuesta.')
        }
        return {
          content: [{ type: 'text', text: JSON.stringify(output.data) }],
          structuredContent: output.data,
          isError: !output.data.ok
        }
      }
    }
  }

  const tools = [
    tool<{ path?: string }>('scan_repository', ({ path = '.' }) => session.scanRepository(path)),
    tool<{ scanId: string }>('get_project_overview', ({ scanId }) => session.getProjectOverview(scanId)),
    tool<FileQuery>('get_dependencies', ({ scanId, file, direction = 'both' }) => session.getDependencies(scanId, file, direction)),
    tool<FileQuery>('generate_diagram', ({ scanId, file, direction = 'both' }) => session.generateDiagram(scanId, file, direction))
  ]

  const server = new Server({ name: packageInfo.name, version: packageInfo.version }, { capabilities: { tools: {} } })
  server.onerror = () => report('MCP_PROTOCOL_ERROR')
  server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: tools.map(tool => tool.definition) }))
  server.setRequestHandler(CallToolRequestSchema, request => {
    const registered = tools.find(tool => tool.definition.name === request.params.name)
    if (!registered) throw new McpError(ErrorCode.InvalidParams, 'Herramienta MCP desconocida.')
    if (request.params.task) throw new McpError(ErrorCode.InvalidParams, 'La herramienta se invoca directamente, sin tareas.')
    return registered.call(request.params.arguments ?? {})
  })
  return server
}
