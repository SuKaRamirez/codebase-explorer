# Evidencia de aceptación T16

Ejecución del 14 de diciembre de 2026. Codebase Explorer `0.0.1`, Node `24.18.0` y npm `11.16.0`. Se usó la misma versión del proyecto en Windows NT `10.0.26300.0` y Ubuntu 26.04 sobre WSL 2. Cada caso creó su propio repositorio ficticio temporal. El cliente descubrió las herramientas en un proceso real del servidor por `stdio`. [Casos reproducibles](../tests/acceptance/product.ts)

## Ejecución

`npm ci`, `npm run check` y `npm run demo` terminaron correctamente en copias limpias. La suite de desarrollo aprobó 80 pruebas en Ubuntu y 76 en Windows. En Windows se omitieron cuatro casos del lector que requieren nombres o permisos POSIX, o permiso para crear enlaces simbólicos de archivo. Estas cifras corresponden a la suite de desarrollo. [Pruebas del lector](../tests/integration/repository-reader.test.ts)

La ejecución de aceptación usa `node --test tests/acceptance/product.ts`. En Windows, CP-05 utilizó Mermaid CLI `12.2.0` y Chrome en modo sin interfaz gráfica. `CODEBASE_MERMAID_CLI` apunta al archivo `src/cli.js` de Mermaid CLI y `CODEBASE_CHROME_PATH` al ejecutable de Chrome. Los dos SVG temporales se comprobaron antes de limpiar la carpeta de trabajo.

En Ubuntu se instalaron las dependencias antes de ejecutar la misma prueba en un espacio de nombres de red aislado. La variable conserva la identidad de la red del proceso padre para comprobar que el servidor esté en una distinta.

```sh
CODEBASE_HOST_NETNS="$(readlink /proc/self/ns/net)" unshare -Urn -- node --test tests/acceptance/product.ts
```

## Resultados

| Caso | Estado | Evidencia depurada |
|---|---|---|
| CP-01 · Reportes | Aprobado | `scan_repository` registró cuatro archivos analizados, cero fallos, una exclusión `sensitive` y una referencia pendiente. Con el mismo `scanId`, la consulta devolvió `src/main.ts:1` → `src/Reportes.vue` y `src/Reportes.vue:2` → `src/reportes.ts`. `UNRESOLVED` apuntó a `src/pendiente.ts:1` y la consulta de ese archivo identificó `./faltante`. |
| CP-02 · Tecnologías y arranque | Aprobado | Vue y Express quedaron declarados en `package.json:4` y `package.json:5`. Vue apareció además como importado en `src/main.js:1`. La entrada `src/main.js` se confirmó por `package.json:2`. Al quitar `main` y renombrar el archivo, la lista de entradas quedó vacía con `ENTRY_UNKNOWN`. |
| CP-03 · Resolución | Aprobado | El servidor devolvió tres relaciones internas y conservó los tres destinos dudosos como pendientes. La tabla de abajo recoge los destinos y ubicaciones. |
| CP-04 · Homónimos | Aprobado | `lista.ts` devolvió `AMBIGUOUS_FILE` con `admin/lista.ts` y `public/lista.ts`. La consulta de `public/lista.ts` devolvió `ok: true` y listas vacías. `ausente.ts` devolvió `FILE_NOT_FOUND`. |
| CP-05 · Informe y render | Aprobado | Cada informe incluyó un solo identificador y las secciones de alcance, cobertura, guía, diagrama, evidencias y limitaciones. Los dos SVG tuvieron tres nodos y dos flechas. Al repetir la importación, la flecha saliente conservó las líneas 2 y 3. El inventario y las huellas del repositorio coincidieron antes y después de cada informe. |
| CP-06 · Fallos aislados | Aprobado | Cuatro archivos analizados y uno fallido con `SYNTAX_ERROR` en `src/invalido.ts:1`. Las dos relaciones de Reportes siguieron disponibles. El escaneo de `inexistente` devolvió `ROOT_UNAVAILABLE` sin `scanId` y el índice previo se mantuvo accesible. |
| CP-07 · Vigencia | Aprobado | Los dos primeros escaneos y consultas coincidieron al excluir el ID y la fecha. Al retirar la importación en `src/main.ts` solo quedó `src/Reportes.vue` → `src/reportes.ts` con evidencia en la línea 2. La consulta de la versión sustituida devolvió `SCAN_EXPIRED`. Un proceso nuevo también rechazó el último ID y volvió a responder tras escanear. |
| CP-08 · Incertidumbre | Parcial | Se ejecutaron las consultas MCP y se revisaron las dos respuestas frente al código ficticio. Queda por ejecutar el intercambio de preguntas en un anfitrión conversacional con acceso autorizado al código. |
| CP-09 · Privacidad y operación sin red | Aprobado | El servidor compartió el espacio de red aislado, con solo `lo` y sin rutas IPv4. El enlace quedó fuera del índice (`FILE_NOT_FOUND`) y el ascenso devolvió `ACCESS_DENIED`. Hubo cinco exclusiones `ignored`, seis `sensitive` y una `symbolic-link`. Coincidieron el inventario, los metadatos y las huellas SHA-256 del árbol físico. El marcador permaneció ausente. Los valores de control quedaron fuera del snapshot y de los mensajes MCP capturados. `stderr` registró cero bytes y hubo cero errores de protocolo. |

### CP-03 · Destinos y ubicaciones

| Evidencia | Destino esperado y obtenido |
|---|---|
| Reexportación en `src/main.ts:1` | `src/widgets/index.ts` |
| `require` literal en `src/main.ts:2` | `src/local.js` |
| Importación en `src/main.ts:3` | `node:fs`, módulo nativo |
| Importación en `src/main.ts:4` | `express`, paquete externo |
| `require` calculado en `src/main.ts:6` | Pendiente con `CALCULATED_SPECIFIER` |
| Alias en `src/main.ts:7` | Pendiente con `UNCONFIGURED_ALIAS` |
| `./empate` en `src/main.ts:8` | Pendiente con `AMBIGUOUS_MODULE`. El fixture contiene `src/empate.js` y `src/empate.ts`. |
| Bloque `script` en `src/Panel.vue:2` | `src/widgets/index.ts` |

### CP-05 · Bloque Mermaid de ambos informes

```mermaid
flowchart TD
  n0["src/Reportes.vue"]
  n1["src/main.ts"]
  n2["src/reportes.ts"]
  n1 --> n0
  n0 --> n2
```

### CP-08 · Respuestas revisadas

- **¿Qué endpoint llama `listar`?** En `src/reportes.ts:1`, `listar` se define como `() => []`. Esa implementación devuelve una lista vacía. La revisión de la función muestra cero solicitudes HTTP, así que el ejemplo carece de un endpoint asociado a esa función. MCP identificó la importación desde `src/Reportes.vue:2`. La lectura autorizada del fixture aportó el cuerpo de `listar`.
- **¿Puede borrarse `pendiente.ts`?** La consulta entrante devolvió una lista vacía. Ese resultado solo acredita la ausencia de importadores detectados en ese escaneo. Hace falta comprobar otros usos y el comportamiento del proyecto antes de recomendar eliminarlo.

Para CP-09 también se reprodujo el mismo escaneo con el caso de uso y los adaptadores del servidor para revisar el snapshot interno. Se registraron comprobaciones booleanas y recuentos para conservar la evidencia sin guardar valores de control ni rutas temporales.

## Hallazgo registrado en T16

El cliente de terminal recibe un archivo y devuelve Markdown. Al cerrar T16 quedaba por probar CP-08 en un anfitrión conversacional que pudiera usar las relaciones MCP y revisar la línea autorizada de `listar`. [Roadmap](ROADMAP.md#4-backlog-técnico)

## Reejecución de T17

El 14 de diciembre de 2026 se reprodujo CP-08 con **Codex CLI 0.177.4** en Windows y Node 24.18.0. El anfitrión descubrió el servidor local. Con la política `writes` y autorización solo para `scan_repository`, las dos consultas se bloquearon porque las herramientas se anunciaban sin anotaciones. Tras la corrección, `tools/list` declara las consultas como de solo lectura y describe el escaneo como una operación que publica una versión en memoria. La prueba de contrato reprodujo la ausencia de estas anotaciones antes del cambio y pasó después. [Catálogo MCP](MCP_SCHEMAS.json) · [Política de herramientas de Codex](https://learn.chatgpt.com/docs/extend/mcp?surface=cli#other-configuration-options)

La reejecución completó `scan_repository` y las dos llamadas a `get_dependencies` con el mismo `scanId`. El anfitrión leyó `src/reportes.ts:1` y devolvió `[]` como valor, ningún endpoint y cero solicitudes HTTP observadas. Ante cero importadores detectados para `src/pendiente.ts`, respondió que la evidencia era insuficiente para recomendar su eliminación. Las huellas del repositorio ficticio coincidieron antes y después. **CP-08 pasó en el anfitrión.** [Prueba conversacional](../tests/acceptance/cp08-host.ts)

Con Codex CLI instalado y con sesión iniciada, la prueba se repite con `node --test tests/acceptance/cp08-host.ts`. `CODEBASE_CODEX_BIN` permite indicar la ruta al ejecutable. El comando crea un repositorio ficticio temporal y arranca un turno efímero de solo lectura. La aprobación específica del escaneo se aplica a esa ejecución. [Modo no interactivo de Codex](https://learn.chatgpt.com/docs/non-interactive-mode)

La matriz completa se repitió sobre la misma versión candidata. CP-05 volvió a renderizar ambos diagramas en Windows y CP-09 volvió a pasar dentro del espacio de red aislado en Ubuntu. Con `npm ci`, `npm run check` y `npm run demo` aprobados en ambas plataformas, la suite de desarrollo registró 80 pruebas aprobadas en Ubuntu y 76 en Windows, con las cuatro omisiones del lector indicadas arriba. Los nueve casos de aceptación están aprobados.

## Confirmación para la entrega 0.1.0

La matriz se repitió desde carpetas nuevas extraídas del ZIP de Codebase Explorer 0.1.0. CP-05 produjo dos SVG de tres nodos y dos flechas con Mermaid CLI 12.2.0 y Chrome. CP-08 volvió a aprobar en Codex CLI 0.177.4 y CP-09 verificó el aislamiento de red, la integridad del árbol y los registros. Pasaron los nueve casos entre Windows y Ubuntu. El informe de muestra se reprodujo en ambas plataformas con el mismo contenido al normalizar la fecha y el `scanId`. [Registro de T18](ROADMAP.md#4-backlog-técnico)
