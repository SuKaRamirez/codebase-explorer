# Instalación y uso de Codebase Explorer 0.1.0

## Instalar desde el ZIP

Instala Node.js 24 con npm. La entrega se comprobó con Node 24.18.0 y npm 11.16.0 en Windows y Ubuntu 26.04 sobre WSL 2. Desde la carpeta que contiene el ZIP y el archivo `.sha256`, compara el valor de este último con `Get-FileHash -Algorithm SHA256 .\codebase-explorer-0.1.0.zip` en PowerShell o ejecuta `sha256sum -c codebase-explorer-0.1.0.zip.sha256` en Linux. [Descargas de Node.js](https://nodejs.org/en/download)

Descomprime `codebase-explorer-0.1.0.zip` y abre la carpeta `codebase-explorer-0.1.0`. Desde esa carpeta ejecuta los comandos siguientes.

```sh
node --version
npm ci
npm run check
npm run demo
```

En PowerShell, usa `npm.cmd` si la política de ejecución bloquea `npm.ps1`. `npm ci` instala las versiones de `package-lock.json` y puede descargar paquetes en la primera instalación. Ejecuta la instalación en la carpeta de Codebase Explorer. El servidor analiza el repositorio que elijas con acceso de solo lectura. [Documentación de npm ci](https://docs.npmjs.com/cli/v11/commands/npm-ci/)

La demo crea un proyecto temporal y muestra las dos relaciones de `Reportes.vue`, una referencia pendiente y la entrada candidata `src/main.ts`. La comprobación de tipos y las pruebas de desarrollo se ejecutan con `npm run check`. [Evidencia de aceptación](ACCEPTANCE_T16.md)

Codex CLI, Claude Code y Antigravity pueden iniciar el mismo servidor local por `stdio`. En cada configuración se indican dos rutas absolutas. La primera apunta a `src/main.ts` dentro de la instalación de Codebase Explorer. La segunda es la carpeta que cada persona autoriza para el análisis. Los comandos de abajo usan rutas de ejemplo para Windows. En macOS o Linux, sustitúyelas por las rutas de tu equipo. [Codex CLI](https://learn.chatgpt.com/docs/extend/mcp?surface=cli#stdio-servers) · [Claude Code](https://code.claude.com/docs/en/mcp) · [Antigravity](https://antigravity.google/docs/mcp/#mcp-configuration-structure)

## Configurar Codex CLI

La prueba conversacional se hizo con Codex CLI 0.177.4 en Windows, con una sesión iniciada y permisos de solo lectura. Abre `~/.codex/config.toml` y agrega este bloque. Si el cliente no encuentra Node en `PATH`, usa la ruta absoluta al ejecutable en `command`. [Configuración MCP de Codex](https://learn.chatgpt.com/docs/extend/mcp?surface=cli#stdio-servers)

```toml
[mcp_servers.codebase_explorer]
command = "node"
args = ["C:/Herramientas/codebase-explorer-0.1.0/src/main.ts", "C:/Proyectos/reportes"]
default_tools_approval_mode = "writes"
```

Ejecuta `codex mcp list` para comprobar el registro y abre una nueva sesión de Codex. Con el modo `writes`, el anfitrión puede pedirte aprobación para `scan_repository`, que publica una nueva versión del índice en memoria. Al consultar esa versión, el servidor anuncia `get_project_overview`, `get_dependencies` y `generate_diagram` como operaciones de lectura. El servidor se ejecuta como un proceso hijo de Codex y se comunica por `stdio`. [Opciones de aprobación](https://learn.chatgpt.com/docs/extend/mcp?surface=cli#other-configuration-options)

Para repetir la prueba conversacional con un proyecto ficticio, ejecuta `node --test tests/acceptance/cp08-host.ts`. Si el ejecutable de Codex está en otra carpeta, indica su ruta con `CODEBASE_CODEX_BIN`. Esta prueba crea su propia sesión temporal. [Prueba conversacional CP-08](../tests/acceptance/cp08-host.ts)

## Configurar Claude Code

Desde la carpeta del proyecto que quieres analizar, registra el servidor con alcance `local`. Claude Code guarda esta configuración para tu usuario en ese proyecto. Usa `claude mcp list` o `/mcp` dentro de Claude Code para comprobar la conexión. [Configuración MCP de Claude Code](https://code.claude.com/docs/en/mcp)

```sh
claude mcp add --transport stdio --scope local codebase_explorer -- node "C:/Herramientas/codebase-explorer-0.1.0/src/main.ts" "C:/Proyectos/reportes"
claude mcp list
```

## Configurar Antigravity

Abre la configuración de servidores MCP de Antigravity. El archivo global es `~/.gemini/config/mcp_config.json`. Para limitar la configuración a un workspace, usa su archivo `.agents/mcp_config.json`. Si ya hay servidores definidos, agrega solo la entrada `codebase_explorer` dentro de `mcpServers`. Comprueba la conexión en la lista de servidores MCP o con `/mcp` en Antigravity CLI. [Configuración MCP de Antigravity](https://antigravity.google/docs/mcp/#mcp-configuration-structure)

```json
{
  "mcpServers": {
    "codebase_explorer": {
      "command": "node",
      "args": ["C:/Herramientas/codebase-explorer-0.1.0/src/main.ts", "C:/Proyectos/reportes"]
    }
  }
}
```

## Probar el análisis desde el agente

En una sesión local del cliente configurado, elige un archivo de la carpeta autorizada. Con el proyecto ficticio de Reportes puedes usar esta petición.

> Usa `codebase_explorer` para escanear la raíz autorizada. Explora las dependencias entrantes y salientes de `src/Reportes.vue`. Usa el mismo `scanId` para el resumen, la consulta y el diagrama. Devuelve en Markdown el alcance, la cobertura, el diagrama Mermaid, las líneas de evidencia y las limitaciones.

Comprueba que el resultado muestre `src/main.ts` → `src/Reportes.vue` → `src/reportes.ts`, con evidencias en las líneas 1 y 2. La prueba conversacional de referencia se ejecutó en Codex CLI. Repite esta comprobación en las instalaciones de Claude Code y Antigravity que vaya a usar tu equipo. [Informe esperado](REPORTES_EXAMPLE.md) · [Evidencia de aceptación](ACCEPTANCE_T16.md)

Si tienes una copia de la skill compartida de Codebase Explorer, en Codex coloca su carpeta `codebase-explorer`, incluido `SKILL.md`, en `~/.agents/skills/` y úsala con `$codebase-explorer`. La skill indica al agente cómo usar las herramientas del servidor ya configurado y citar las evidencias. [Ubicaciones de skills de Codex](https://learn.chatgpt.com/docs/build-skills#where-codex-loads-local-skills)

## Reproducir el informe de Reportes

El cliente de terminal abre su propia sesión MCP y genera Markdown en la salida estándar. Puedes usarlo con cualquier raíz autorizada y un archivo relativo que exista en ella.

```sh
node examples/mcp-report.ts "C:/Proyectos/reportes" "src/Reportes.vue"
```

Para generar el proyecto ficticio del informe incluido, ejecuta estos comandos en PowerShell desde la carpeta de Codebase Explorer. La ruta temporal de `$reportes` también puede servir como raíz autorizada para probar Codex CLI.

```powershell
$reportes = Join-Path ([System.IO.Path]::GetTempPath()) ('codebase-reportes-' + [guid]::NewGuid().ToString('N'))
node --input-type=module -e "import { writeReportesFixture } from './tests/fixtures/reportes.ts'; await writeReportesFixture(process.argv[1])" $reportes
node examples/mcp-report.ts $reportes src/Reportes.vue
```

En el resultado se esperan cuatro archivos de código, dos flechas y una referencia pendiente. El `scanId` y la hora se asignan al ejecutar el escaneo. [Informe generado](REPORTES_EXAMPLE.md)

## Alcance y límites

- El servidor analiza JS, TS y los bloques `script` y `script setup` compatibles de Vue. Las rutas calculadas y los alias sin configurar pueden quedar como referencias pendientes.
- Las flechas representan dependencias internas directas. El comportamiento en ejecución, las llamadas HTTP y la posibilidad de eliminar un archivo requieren evidencia adicional.
- El diagrama admite hasta 50 relaciones y 100 evidencias por relación. Cuando las herramientas recortan resultados, el informe lo indica y conserva los recuentos globales de cobertura.
- El índice vive en memoria. Tras editar los archivos o reiniciar el servidor, ejecuta un nuevo escaneo y usa su `scanId` para las consultas. Si un nombre es ambiguo, elige una de las rutas relativas que devuelve la herramienta.
- El servidor funciona sin red, usa acceso de solo lectura y excluye enlaces simbólicos y archivos sensibles. El anfitrión conversacional gestiona sus propias conexiones y los datos que recibe. La prueba del servidor sin red se ejecutó de forma independiente en Ubuntu sobre WSL. [Alcance y controles](ARCHITECTURE.md#7-errores-y-límites-de-confianza) · [Evidencia de CP-09](ACCEPTANCE_T16.md#resultados)
