# Codebase Explorer 0.1.0

Proyecto TypeScript para explorar dependencias. El servidor MCP local conecta el lector, los analizadores y el grafo de sesión con un cliente mediante `stdio`. La demo independiente usa un proyecto ficticio para mostrar las relaciones y una entrada candidata.

La entrega incluye el código, las pruebas y la documentación. [Instalación en Codex CLI, Claude Code y Antigravity](docs/INSTALLATION.md) · [Informe de Reportes](docs/REPORTES_EXAMPLE.md) · [Evidencia de aceptación](docs/ACCEPTANCE_T16.md#reejecución-de-t17)

## Abrir en VS Code o en otro IDE compatible con TypeScript

1. Instala Node.js 24 con npm. Descomprime el ZIP.
2. Abre la carpeta `codebase-explorer-0.1.0` que contiene `package.json`.
3. En la terminal integrada ejecuta los comandos siguientes, uno a la vez.

```sh
node --version
npm ci
npm run check
npm run demo
```

En Windows, si PowerShell bloquea npm.ps1, usa la terminal Command Prompt o escribe npm.cmd en lugar de npm. La primera instalación descarga las dependencias. Una vez instaladas, también puedes ejecutar `node examples/demo.ts` con Node 24.

## Primera sesión

Abre `examples/demo.ts` y pon un punto de interrupción en la llamada a `session.getDependencies`. En una terminal de depuración de JavaScript de VS Code ejecuta `npm run demo`. Observa las dos relaciones y la referencia pendiente. La demo crea los archivos ficticios de Reportes en una carpeta temporal y la elimina al terminar. Para ver cómo se construye y publica el índice, sigue la llamada a `session.scanRepository`.

Prueba `npm run demo -- main.ts` o `npm run demo -- src/main.ts` para cambiar el archivo consultado. Como ejercicio, añade `'incoming'` como tercer argumento de `session.getDependencies` y ejecuta la demo con `Reportes.vue` para ver únicamente la relación que llega a la pantalla.

Ejecuta `npm run test:watch` durante el desarrollo. `npm run check` comprueba tipos y ejecuta las pruebas del grafo, el lector y el analizador.

## Lector local

El puerto `RepositoryReader` ofrece `inventory()` y `read(file)`. El adaptador `NodeRepositoryReader` recibe la raíz local autorizada y, opcionalmente, una subcarpeta relativa. `inventory()` devuelve `files` con rutas relativas ordenadas y separadores `/`, `excluded` con recuentos por motivo y `diagnostics` con fallos aislados. Al leer, el adaptador vuelve a comprobar la ruta y abre el archivo en modo de solo lectura.

El filtro excluye `.git`, `node_modules`, `dist`, `build`, `coverage`, `.env*`, las carpetas `.aws` y `.ssh`, y los nombres y extensiones de credenciales definidos por la política de exclusión. Se omiten los enlaces simbólicos del inventario. Las pruebas de integración usan archivos ficticios y verifican que se rechazan los intentos de leer directamente archivos excluidos o rutas externas. [Pruebas del lector](tests/integration/repository-reader.test.ts)

Cada carpeta excluida cuenta como una entrada y se omite su contenido. Los recuentos solo incluyen el motivo y la cantidad. Si la raíz está inaccesible, `inventory()` falla con `ROOT_UNAVAILABLE`. Si falla una subcarpeta, los demás archivos siguen en el inventario. Si un archivo inventariado resulta ilegible al abrirlo, `read(file)` rechaza la lectura con `FILE_UNREADABLE` y su ruta relativa. Las demás lecturas siguen disponibles.

`npm test -- tests/integration/repository-read-only.test.ts` ejecuta la prueba de integridad del lector. Enumera los cuatro archivos de código de Reportes, compara huellas SHA-256 antes y después, verifica los rechazos y comprueba que el script marcador quede inactivo. [Prueba de integridad](tests/integration/repository-read-only.test.ts)

## Analizador de JavaScript y TypeScript

El puerto `SourceAnalyzer` comprueba si admite un archivo y analiza su texto. El adaptador de TypeScript trabaja con un archivo virtual en memoria. Reconoce importaciones estáticas, reexportaciones y llamadas directas `require(...)` de `.js` y `.ts`. Devuelve el nombre literal del módulo y la posición inicial de la declaración o llamada, con línea y columna desde uno. Una llamada `require` calculada conserva su posición para que el resolvedor pueda registrarla como pendiente.

Si el compilador detecta un error sintáctico, el resultado marca el análisis como fallido y contiene el código `SYNTAX_ERROR` y su posición. `npm test -- tests/unit/typescript-source-analyzer.test.ts` comprueba las posiciones, los archivos malformados y el alcance de las referencias extraídas. [Pruebas del analizador JS y TS](tests/unit/typescript-source-analyzer.test.ts)

## Analizador de Vue

El adaptador usa `@vue/compiler-sfc` para localizar los bloques `script` y `script setup`, y pasa su texto al mismo analizador de JavaScript y TypeScript. Convierte las posiciones relativas de cada bloque a líneas y columnas de todo el archivo `.vue`. Así conserva cada declaración repetida y puede distinguir importaciones en la misma línea. [Especificación de componentes Vue](https://vuejs.org/api/sfc-spec)

El analizador admite bloques en línea con JavaScript por defecto o con `lang="js"` o `lang="ts"`. Un bloque con `src` o con otro lenguaje se señala como `UNSUPPORTED_SCRIPT` cuando la estructura del componente es válida. `npm test -- tests/unit/vue-source-analyzer.test.ts` comprueba las posiciones y los diagnósticos en componentes ficticios. [Pruebas del analizador Vue](tests/unit/vue-source-analyzer.test.ts)

## Resumen del proyecto

`getProjectOverview` reúne las carpetas del inventario, las tecnologías y los posibles puntos de entrada. Los `package.json` inventariados se leen como JSON. El resumen conserva por separado las evidencias `declared` de `dependencies`, `devDependencies`, `peerDependencies` y `optionalDependencies`, y las evidencias `imported` de referencias externas vistas en el código. Una referencia a `vue/server-renderer`, por ejemplo, aporta evidencia para el paquete `vue`. [Campos de package.json en npm](https://docs.npmjs.com/files/package.json/#dependencies)

Un `main` que apunta a un archivo de código inventariado se cita con la ruta y la línea del manifiesto. Cuando faltan entradas declaradas utilizables, `main.js`, `main.ts`, `index.js` o `index.ts` en la raíz o en `src/` se consideran candidatos inferidos si pudieron analizarse. Si falta evidencia se emite `ENTRY_UNKNOWN`. [Pruebas del resumen](tests/integration/project-overview.test.ts)

## Consulta de dependencias

`getDependencies` acepta un nombre de archivo con sus mayúsculas originales o una ruta relativa. Si varias rutas comparten el nombre, devuelve `AMBIGUOUS_FILE` con los candidatos ordenados. `./lista.ts` selecciona explícitamente el archivo de la raíz. Si hay más de 100 coincidencias, la consulta pide la ruta completa.

Un archivo ausente devuelve `FILE_NOT_FOUND`. Uno sin vecinos devuelve una consulta válida con listas vacías y cobertura. `FILE_INCOMPLETE` advierte que el análisis del archivo seleccionado quedó incompleto y conserva las relaciones entrantes conocidas. [Pruebas de consulta](tests/integration/scan-repository.test.ts)

## Vigencia del índice

`session.scanRepository()` devuelve un `scanId` para consultar el resumen o las dependencias. Mientras se prepara un nuevo escaneo, el identificador vigente sigue funcionando y una segunda solicitud recibe `SCAN_BUSY`. Un escaneo exitoso publica el nuevo índice en un solo paso. A partir de ese momento el identificador anterior devuelve `SCAN_EXPIRED`. Si falla la raíz, se conserva la versión vigente. Cada sesión nueva empieza con el almacén vacío. [Pruebas de sesión](tests/integration/repository-session.test.ts)

## Servidor MCP por stdio

Tras `npm ci`, configura el cliente MCP para ejecutar `node` con dos argumentos. El primero es la ruta a `src/main.ts` de Codebase Explorer. El segundo es la carpeta que autorizas para el análisis. El cliente abre el proceso y se comunica por entrada y salida estándar. La configuración conversacional se verificó con Codex CLI 0.177.4 en Windows. [Guía del cliente probado](docs/INSTALLATION.md#configurar-codex-cli)

El cliente descubre `scan_repository`, `get_project_overview`, `get_dependencies` y `generate_diagram`. Primero llama a `scan_repository` y luego pasa el `scanId` devuelto a las consultas. El servidor usa la revisión MCP `2025-11-25` mediante el SDK v1 y valida argumentos y respuestas con los esquemas JSON del proyecto. `npm test -- tests/contract/mcp-stdio.test.ts` prueba el intercambio real entre cliente y servidor. [SDK de TypeScript para MCP v1](https://ts.sdk.modelcontextprotocol.io/) · [Esquemas](docs/MCP_SCHEMAS.json)

`generate_diagram` admite el mismo archivo y la misma dirección que `get_dependencies`. Devuelve Mermaid y una lista `edges` con las evidencias de cada flecha. Dibuja hasta 50 relaciones internas directas y devuelve hasta 100 evidencias por relación. El campo `truncated` indica si se recortó alguna lista. Un archivo aislado se representa con un solo nodo. [Sintaxis de Mermaid para etiquetas](https://mermaid.js.org/syntax/flowchart.html#entity-codes-to-escape-characters)

## Informe Markdown desde un cliente MCP

Con las dependencias instaladas, ejecuta el cliente de ejemplo con una raíz autorizada y un archivo relativo de esa carpeta.

```sh
npm run report -- "C:/ruta/al/repositorio" "src/Reportes.vue"
```

El cliente abre su propia sesión del servidor, descubre las cuatro herramientas y solicita los datos de un mismo `scanId`. Si la versión vence mientras consulta, repite el escaneo una vez. El informe sale por la terminal. Para obtener Markdown puro, ejecuta `node examples/mcp-report.ts` con los mismos argumentos. Si el nombre es ambiguo, el cliente muestra las rutas candidatas en la salida de errores. [Cliente de ejemplo](examples/mcp-report.ts)

En Reportes, una flecha puede citar dos declaraciones si ambas importan el mismo módulo. El informe distingue una entrada inferida por el nombre `main.ts` de una entrada confirmada por el campo `main` de `package.json`, y señala recortes y referencias pendientes. [Pruebas del informe](tests/integration/mcp-report.test.ts)

## Estado de la entrega

La versión 0.1.0 corresponde al MVP local. El ZIP incluye `package-lock.json` para reproducir la instalación con `npm ci`. [Roadmap y verificación de la entrega](docs/ROADMAP.md#4-backlog-técnico)
