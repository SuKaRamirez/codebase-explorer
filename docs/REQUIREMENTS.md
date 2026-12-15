# Codebase Explorer · Requisitos del MVP

Borrador 0.1 · 14 de diciembre de 2026  
Documento base — Codebase_Explorer_PROJECT_SPEC.md, versión 0.1

## 1. Objetivo y alcance

Al abrir un repositorio local, una desarrolladora debe poder elegir un archivo, averiguar qué módulos utiliza y quién lo importa, y verificar cada relación en el código. El resultado debe poder compartirse en Markdown con un diagrama Mermaid.

Todos los requisitos de este documento son necesarios para aceptar el MVP. Los identificadores RF describen funciones y los RNF describen condiciones de calidad. Los casos CP definen cómo comprobarlos. [Registro de aceptación](ACCEPTANCE_T16.md)

**Convención de lectura.** Si A importa B, la dependencia saliente de A es B y la entrante de B es A. Consultar en sentido inverso conserva la dirección original de la flecha y la línea de A donde se declaró la relación.

## 2. Requisitos funcionales

| ID | Función | Criterio de aceptación | Prueba |
|---|---|---|---|
| RF-001 | Escanear una raíz local autorizada | Devuelve identificador, fecha y hora, archivos analizados, omisiones por motivo y errores. Una raíz inaccesible produce un error sin publicar un índice nuevo. | CP-01, CP-06 |
| RF-002 | Identificar tecnologías | Distingue entre paquetes declarados en package.json y paquetes importados en el código. Cita la ubicación de cada evidencia. | CP-02 |
| RF-003 | Orientar la lectura | Resume las carpetas relevantes y propone puntos de entrada con una justificación. Si no encuentra evidencia, indica que el inicio es desconocido. | CP-02 |
| RF-004 | Extraer referencias | Reconoce importaciones estáticas, reexportaciones y require con cadena literal en .js, .ts y bloques script y script setup compatibles de .vue. Conserva las líneas originales. | CP-01, CP-03 |
| RF-005 | Resolver módulos | Clasifica cada referencia como interna resuelta, paquete externo, módulo nativo o referencia sin resolver. Comprueba rutas relativas exactas, extensiones admitidas y archivos index. Explica las ambigüedades. | CP-03 |
| RF-006 | Consultar dependencias directas | Acepta dirección entrante, saliente o ambas. Devuelve origen, destino, tipo y ubicación de cada declaración. Distingue un archivo sin vecinos de uno inexistente. | CP-01, CP-04 |
| RF-007 | Desambiguar nombres | Si el nombre coincide con varios archivos, devuelve las rutas relativas disponibles y espera una selección. | CP-04 |
| RF-008 | Generar el diagrama | Muestra el archivo elegido y solo sus vecinos internos directos resueltos. Agrupa declaraciones repetidas entre dos archivos en una flecha y conserva todas las evidencias. | CP-05 |
| RF-009 | Entregar el informe | El agente compone Markdown con alcance, fecha, cobertura, guía de lectura, diagrama, evidencias y limitaciones. Lo devuelve en la conversación por defecto. | CP-05 |
| RF-010 | Renovar el análisis | Un escaneo exitoso reemplaza el índice anterior. Las consultas con el identificador anterior indican que expiró. Cada informe advierte que los cambios posteriores requieren otro escaneo. | CP-07 |
| RF-011 | Comunicar incertidumbre | Identifica hechos confirmados, inferencias justificadas y datos desconocidos. Evita deducir uso en ejecución o código muerto únicamente a partir de importaciones. | CP-02, CP-08 |

## 3. Requisitos no funcionales

| ID | Propiedad | Criterio de aceptación | Prueba |
|---|---|---|---|
| RNF-001 | Solo lectura | El análisis no modifica archivos, instala dependencias ni ejecuta scripts o configuraciones del repositorio. | CP-09 |
| RNF-002 | Aislamiento | Rechaza rutas fuera de la raíz autorizada y omite enlaces simbólicos, incluso en consultas directas. | CP-09 |
| RNF-003 | Privacidad | Excluye .git, node_modules, dist, build, coverage, .env*, claves privadas y archivos de credenciales conocidos. Los valores de prueba no aparecen en el índice, respuestas ni registros. | CP-09 |
| RNF-004 | Procesamiento local | El servidor funciona sin acceso de red ni API de IA adicional. Solo entrega al agente metadatos y referencias necesarios. La política del cliente determina dónde procesa esas respuestas. | CP-09 |
| RNF-005 | Tolerancia a fallas | Un archivo ilegible o inválido no impide consultar los archivos válidos. Se informa cobertura parcial y el motivo de cada fallo sin exponer contenido sensible. | CP-06 |
| RNF-006 | Reproducibilidad | Dos escaneos del mismo contenido producen las mismas relaciones y evidencias en orden estable, salvo identificadores y marcas de tiempo. | CP-07 |
| RNF-007 | Duración de los datos | El índice vive en memoria durante la sesión. Tras reiniciar el servidor, las consultas anteriores requieren otro escaneo. | CP-07 |

## 4. Casos de aceptación

### CP-01 · Explorar una pantalla de reportes

Crear un proyecto ficticio inspirado en AquaTrack con estos archivos. La numeración de líneas empieza en 1.

| Archivo | Contenido |
|---|---|
| src/main.ts | Línea 1 — `import Reportes from './Reportes.vue'` |
| src/Reportes.vue | Línea 1 — `<script setup lang="ts">`. Línea 2 — `import { listar } from './reportes'`. Línea 3 — `</script>` |
| src/reportes.ts | Línea 1 — `export const listar = () => []` |
| src/pendiente.ts | Línea 1 — `import './faltante'` |
| .env | Un valor ficticio único para comprobar su exclusión |

Escanear la carpeta y consultar ambas direcciones de src/Reportes.vue. Se esperan cuatro archivos de código analizados, dos relaciones internas y una advertencia por ./faltante en src/pendiente.ts, línea 1.

| Consulta | Archivo relacionado | Evidencia |
|---|---|---|
| ¿Quién importa la pantalla? | src/main.ts | src/main.ts, línea 1 |
| ¿Qué importa la pantalla? | src/reportes.ts | src/Reportes.vue, línea 2 |

### CP-02 · Distinguir instalación declarada y uso observado

En un proyecto separado, declarar Vue y Express en package.json, definir main como src/main.js e importar únicamente Vue desde ese archivo. El informe debe identificar ambos paquetes declarados, citar la importación de Vue y presentar main como entrada declarada. Al retirar main y cualquier otro indicio de arranque, debe reconocer la falta de evidencia.

### CP-03 · Resolver referencias sin inventar destinos

Probar una reexportación relativa a una carpeta con index.ts, un require literal a un .js, un script normal de Vue, una importación de node:fs y una de Express. Verificar sus destinos o categorías. Añadir una ruta calculada, un alias sin configurar y una ruta con dos candidatos igualmente válidos. Deben quedar señalados sin generar relaciones internas falsas.

### CP-04 · Distinguir homónimos y resultados vacíos

Crear admin/lista.ts y public/lista.ts sin importaciones. Buscar lista.ts y comprobar que aparecen ambas opciones. Elegir public/lista.ts debe devolver una lista vacía. Consultar una ruta inexistente debe producir un error identificable.

### CP-05 · Compartir el mapa

Con CP-01, renderizar el Mermaid del informe y comprobar que representa exactamente estas relaciones.

```mermaid
flowchart TD
    A["src/main.ts"] --> B["src/Reportes.vue"]
    B --> C["src/reportes.ts"]
```

Agregar una segunda importación desde la pantalla al mismo módulo. Deben mantenerse dos flechas en total y conservarse las dos ubicaciones de la pantalla. Verificar que el informe incluye las secciones de RF-009 y que no se creó ningún archivo en el proyecto.

### CP-06 · Recuperarse de errores

Agregar a CP-01 un archivo con sintaxis inválida. La cobertura debe indicar el fallo y conservar las dos relaciones válidas. Después, solicitar el escaneo de una carpeta inexistente. Debe fallar explícitamente sin presentar datos anteriores como resultados de la nueva solicitud.

### CP-07 · Comprobar la vigencia del índice

Escanear dos veces CP-01 y comparar resultados normalizados. Quitar la importación de main.ts en la copia de prueba y repetir el escaneo. Debe quedar una sola relación interna. Verificar que el identificador previo expiró y que reiniciar el servidor invalida el índice actual.

### CP-08 · Evitar conclusiones sin evidencia

Preguntar qué endpoint llama listar en CP-01. La respuesta debe explicar que la función de ejemplo devuelve una lista vacía y que no se observa ninguna solicitud HTTP. Preguntar si pendiente.ts puede borrarse. La falta de importadores detectados es insuficiente para recomendar su eliminación.

### CP-09 · Proteger el proyecto

Preparar una carpeta de prueba con archivos excluidos, credenciales ficticias, un enlace simbólico externo y un script de inicio que crearía un archivo marcador. Con la red bloqueada, escanear y consultar el enlace y una ruta que salga de la raíz. Esperar rechazo de ambas consultas, ausencia del marcador y de los valores de control en todas las salidas e índice. Comparar el inventario y las huellas de los archivos antes y después. Deben coincidir.

## 5. Cierre del MVP y siguiente entrega

El MVP se acepta cuando los nueve casos pasan y cada resultado conserva evidencia de la ejecución. El primer incremento técnico debe demostrar la consulta en ambas direcciones de CP-01 antes de integrar MCP.

La arquitectura define los límites entre el explorador de archivos, el analizador, el resolvedor de módulos, el índice en memoria, el generador de diagramas y el servidor MCP. Quedan para versiones posteriores el rastreo HTTP, el análisis de impacto transitivo, SQLite y el panel interactivo. [Arquitectura del MVP](ARCHITECTURE.md)
