# Codebase Explorer · Arquitectura del MVP

Decisión de diseño · Versión 0.1 · 14 de diciembre de 2026  
Base documental — PROJECT_SPEC y REQUIREMENTS, ambos en versión 0.1.

## 1. Decisión principal

Construiremos un servidor local en TypeScript y Node.js, con arquitectura hexagonal modular. Un solo proceso contiene el análisis y atiende a un cliente MCP por entrada y salida estándar. Mantiene un índice en memoria durante la sesión. El usuario elige la raíz autorizada al iniciar el proceso.

La primera pregunta que debe resolver el núcleo es «¿Quién importa Reportes.vue y qué importa ese componente?». Para contestarla necesita archivos, referencias y ubicaciones. La forma de recibir la pregunta o dibujar la respuesta queda fuera del dominio.

En esta arquitectura, un **puerto** es una interfaz que expresa una necesidad del núcleo. Un **adaptador** es la implementación que la satisface. Por ejemplo, el analizador pide texto mediante RepositoryReader. Durante una prueba, ese puerto puede leer una colección de archivos ficticios en memoria.

## 2. Componentes y dirección de las dependencias

Las flechas representan dependencias de código. Los adaptadores externos implementan interfaces definidas por la aplicación. La comunicación con el agente queda en el adaptador MCP.

```mermaid
flowchart TD
    M["Adaptador MCP"] --> U["Casos de uso"]
    U --> D["Dominio y grafo"]
    U --> P["Puertos de salida"]
    P --> D
    F["Lector local"] --> P
    A["Analizadores JS, TS y Vue"] --> P
    I["Índice en memoria"] --> P
    V["Generador Mermaid"] --> P
```

| Componente | Responsabilidad | Límite |
|---|---|---|
| Dominio | Clasificar referencias, resolver rutas sobre un inventario y consultar relaciones | Solo recibe datos. No accede al disco, al protocolo ni a bibliotecas de análisis. |
| Aplicación | Coordinar escaneos y consultas, vigencia y cobertura | Usa interfaces propias y devuelve resultados estructurados. |
| Adaptador MCP | Validar solicitudes, invocar casos de uso y traducir errores | Nunca acepta una ampliación de la raíz autorizada. |
| Adaptadores de salida | Leer archivos, analizar sintaxis, almacenar el índice y producir Mermaid | Traducen formatos externos a datos del dominio y viceversa. |
| Agente anfitrión | Redactar el informe Markdown y explicar hallazgos | Debe citar las evidencias y conservar las advertencias. |
| main.ts | Crear los adaptadores e inyectarlos en los casos de uso | Único punto que elige las implementaciones concretas. |

## 3. Entradas al núcleo

| Herramienta MCP | Caso de uso | Resultado mínimo |
|---|---|---|
| scan_repository | ScanRepository | Identificador, fecha, cobertura, exclusiones agrupadas y advertencias |
| get_project_overview | GetProjectOverview | Carpetas, tecnologías declaradas y observadas, entradas candidatas y evidencias |
| get_dependencies | GetDependencies | Relaciones directas según dirección, ubicaciones y referencias pendientes |
| generate_diagram | GenerateDiagram | Diagrama de vecinos internos directos y correspondencia entre flechas y evidencias |

El agente combina estas respuestas para redactar Markdown. Cada respuesta incluye el identificador del análisis utilizado. Si cambia durante la elaboración del informe, se vuelven a consultar los datos para evitar mezclar versiones. La prueba del informe se realiza con el agente integrado.

## 4. Puertos de salida

| Interfaz | Operaciones propuestas | Adaptador inicial |
|---|---|---|
| RepositoryReader | Inventariar y leer por identificador de archivo permitido | Sistema de archivos de Node.js, solo lectura |
| SourceAnalyzer | Determinar compatibilidad y extraer referencias con posición | Analizador sintáctico de TypeScript y compilador de componentes Vue |
| ManifestReader | Interpretar texto de package.json y localizar declaraciones | Analizador JSON con posiciones de origen |
| SnapshotStore | Obtener el índice vigente y reemplazarlo al completar un escaneo | Memoria privada de la sesión |
| DiagramRenderer | Convertir un subgrafo y sus evidencias en una representación visual | Mermaid con identificadores generados y etiquetas escapadas |

El adaptador de JavaScript y TypeScript usa TypeScript con un único archivo virtual en memoria. Entrega referencias con sus posiciones originales y diagnósticos sintácticos con códigos depurados. Las llamadas `require` con argumentos calculados conservan la posición para la etapa de resolución. Para agregar otro lenguaje, se registra un analizador, se incorpora su política de resolución y se prueba la conservación de posiciones. El adaptador MCP se mantiene mientras el formato de las relaciones siga siendo compatible.

## 5. Escaneo y publicación del índice

1. **Delimitar.** El lector verifica la raíz configurada. Solo admite la propia raíz o una subcarpeta autorizada. Comprueba los componentes de la ruta, omite enlaces simbólicos y valida la pertenencia por segmentos antes de leer.
2. **Inventariar.** Ordena las rutas relativas con separador uniforme. Excluye .git, node_modules, dist, build, coverage, .env*, claves privadas y nombres de credenciales conocidos. Cuenta omisiones por motivo. El inventario completo permite resolver referencias sin depender del orden de lectura.
3. **Analizar.** Procesa cada archivo compatible como texto. Extrae importaciones estáticas, reexportaciones y require literal mediante el árbol sintáctico. En Vue, el compilador localiza `script` y `script setup`, y el analizador de JavaScript y TypeScript procesa el contenido de cada bloque en línea. El inicio del contenido desplaza la línea de cada resultado y, en la primera línea del bloque, también su columna. Las posiciones originales empiezan en 1. [Especificación de componentes Vue](https://vuejs.org/api/sfc-spec)
4. **Resolver.** El dominio busca la ruta relativa en el inventario. Prueba el archivo exacto, después las extensiones compatibles y finalmente `index` con esas extensiones. Si el archivo exacto tiene un tipo fuera del alcance, registra un destino no analizable. Un empate se conserva como referencia pendiente con sus candidatos ordenados. El punto de entrada aporta el reconocimiento de módulos nativos de Node. Una referencia con forma de paquete se clasifica como externa por su sintaxis. Los alias con prefijos como `@/` o `#` y las expresiones calculadas quedan pendientes. [API de módulos nativos de Node.js](https://nodejs.org/download/release/v24.16.0/docs/api/module.html#moduleisbuiltinmodulename)
5. **Preparar la guía.** El lector entrega el texto de cada `package.json` inventariado al adaptador de manifiestos. El adaptador valida el JSON y localiza las claves de dependencias y `main`. El dominio conserva por separado las declaraciones y las referencias a paquetes observadas en el código. Un `main` que se resuelve contra el inventario aporta una entrada declarada con su línea de origen. Un nombre convencional como `src/main.ts` aporta una inferencia. Sin indicios suficientes se informa que el inicio es desconocido. [Campo `main` en npm](https://docs.npmjs.com/files/package.json/#main)
6. **Publicar.** Construye ambas direcciones del grafo y valida sus invariantes. Sustituye el índice en una sola operación y asigna un identificador nuevo. Descarta el texto fuente y los árboles sintácticos después de extraer los datos necesarios.

**Consistencia de la sesión.** `SnapshotStore` reserva el escaneo antes de abrir la raíz y libera la reserva cuando termina. Un segundo intento simultáneo devuelve `SCAN_BUSY`. Mientras se construye el reemplazo, las consultas con el `scanId` vigente siguen usando la versión anterior. El almacén en memoria publica el índice nuevo mediante una sola asignación. Si falla la raíz, el índice previo conserva su identidad y el intento fallido devuelve `ROOT_UNAVAILABLE`. Un fallo aislado produce un nuevo índice parcial con advertencias. Al publicar otra versión o al iniciar una sesión nueva, las consultas con el identificador anterior devuelven `SCAN_EXPIRED`.

## 6. Cómo se responde una consulta

El índice conserva archivos, declaraciones y dos mapas que apuntan a las mismas relaciones. El mapa de salidas agrupa por origen y el de entradas por destino. Una relación interna requiere un origen y un destino inventariados. Cada declaración conserva su propia evidencia aunque varias compartan la misma flecha.

```mermaid
sequenceDiagram
    participant C as Cliente MCP
    participant U as GetDependencies
    participant S as Índice de sesión
    participant G as Grafo
    C->>U: Consultar Reportes.vue en ambas direcciones
    U->>S: Validar identificador y obtener versión
    S-->>U: Índice vigente
    U->>G: Buscar archivo y vecinos
    G-->>U: Entradas, salidas y líneas originales
    U-->>C: Relaciones y cobertura de la consulta
```

En el proyecto ficticio de CP-01, la consulta devuelve lo siguiente.

| Dirección desde Reportes.vue | Origen | Destino | Declaración |
|---|---|---|---|
| Entrante | src/main.ts | src/Reportes.vue | src/main.ts, línea 1 |
| Saliente | src/Reportes.vue | src/reportes.ts | src/Reportes.vue, línea 2 |

La consulta inversa conserva el lugar de la declaración. Si se elimina la importación de main.ts y se vuelve a escanear, queda solo la fila saliente. La referencia a ./faltante en pendiente.ts figura en la cobertura general y queda fuera del diagrama de la pantalla.

El caso de uso del diagrama toma el mismo subgrafo que la consulta. El índice agrupa las declaraciones por par origen-destino y el caso de uso aplica el límite antes de llamar a `DiagramRenderer`. El adaptador Mermaid asigna identificadores internos estables a los nodos y escapa los nombres. El campo `edges` contiene las evidencias de las flechas dibujadas. Una relación estática confirma una referencia entre archivos. Establecer el orden de ejecución exige evidencia adicional.

## 7. Errores y límites de confianza

| Situación | Comportamiento observable |
|---|---|
| Nombre repetido | Devolver opciones relativas ordenadas y esperar una selección. |
| Archivo inexistente | Informar que no pertenece al inventario consultable. |
| Archivo válido sin vecinos | Devolver una lista vacía e indicar la cobertura. |
| Archivo con fallo de análisis | Indicar análisis incompleto. Distinguir las entradas conocidas de las salidas desconocidas. |
| Identificador anterior o sesión reiniciada | Indicar que se requiere el identificador vigente o un escaneo nuevo. |
| Ruta fuera de alcance | Rechazar antes de acceder al contenido, sin exponer rutas externas. |

El servidor opera sin red y sin ejecutar código, scripts ni configuraciones del repositorio. Su salida estándar se reserva para MCP. Los diagnósticos se envían por la salida de errores con códigos y recuentos, sin fragmentos de código. Las respuestas omiten valores secretos, rutas absolutas y texto libre del repositorio que no sea necesario. Los nombres de archivos se tratan como datos.

El agente recibe metadatos y referencias y puede procesarlos fuera del equipo según su configuración. Un análisis local no garantiza que el cliente opere sin red. Los filtros de archivos sensibles se validarán con valores ficticios y una lista explícita de exclusiones en las pruebas.

## 8. Organización propuesta del código

| Ruta | Contenido |
|---|---|
| src/domain/ | Tipos de evidencia, reglas de resolución, grafo y consultas puras |
| src/application/ports/ | Interfaces que necesita la aplicación |
| src/application/use-cases/ | Los cuatro casos de uso |
| src/adapters/in/mcp/ | Registro de herramientas, validación y traducción de errores |
| src/adapters/out/filesystem/ | Delimitación de raíz, inventario y lectura |
| src/adapters/out/analyzers/ | Analizadores por lenguaje y manifiesto |
| src/adapters/out/memory/ | Almacén de la sesión |
| src/adapters/out/mermaid/ | Representación del subgrafo |
| src/main.ts | Construcción e inicio del servidor |
| tests/ | Pruebas unitarias, integración, aceptación y proyectos ficticios |

## 9. Trazabilidad y orden de implementación

| Bloque que se verificará | Requisitos | Casos |
|---|---|---|
| Inventario, límites y cobertura | RF-001, RNF-001, RNF-002, RNF-003, RNF-005 | CP-01, CP-06, CP-09 |
| Tecnologías, guía e incertidumbre | RF-002, RF-003, RF-011 | CP-02, CP-08 |
| Extracción y resolución | RF-004, RF-005 | CP-01, CP-03 |
| Consultas y desambiguación | RF-006, RF-007 | CP-01, CP-04 |
| Diagrama e informe integrado | RF-008, RF-009 | CP-05 |
| Renovación y duración del índice | RF-010, RNF-006, RNF-007 | CP-07 |
| Ejecución local del servidor | RNF-004 | CP-09 |

**Primer incremento.** Probar el grafo con las dos relaciones de CP-01 en memoria. Conectar después el lector y los analizadores a los archivos ficticios y comprobar las líneas originales. Integrar MCP cuando ambas consultas funcionen desde el núcleo. Finalmente, renderizar el diagrama y validar el informe con el cliente.

**Decisiones pendientes para MCP_TOOLS.md.** Concretar los esquemas de entrada y salida, nombres de errores, límites de respuesta y ejemplos de invocación. La persistencia en disco, el seguimiento de llamadas HTTP y el análisis transitivo quedan fuera del MVP.
