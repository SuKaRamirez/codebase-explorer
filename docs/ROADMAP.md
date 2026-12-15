# Codebase Explorer · Roadmap del MVP

Etapa 06 · Versión 0.1 · 14 de diciembre de 2026

**Meta de la primera entrega local.** Abrir un cliente MCP, seleccionar una carpeta autorizada y preguntar qué archivos están relacionados con Reportes.vue. El agente debe devolver un informe Markdown con un diagrama, líneas verificables y una explicación de las referencias que quedaron pendientes.

## 1. Tiempo y alcance

Plan para una desarrolladora que aprende MCP mientras implementa el proyecto. Se estiman 72 horas de trabajo en seis sprints de 12 horas, más 8 horas de reserva. La estimación incluye aprendizaje, pruebas, correcciones ordinarias y documentación. El escenario base supone seis horas semanales, distribuidas en tres sesiones de dos horas. No hay una fecha de inicio comprometida.

| Disponibilidad | Construcción y validación | Con reserva, redondeado a semanas completas |
|---|---:|---:|
| 4 h por semana | 18 semanas | 20 semanas |
| 6 h por semana | 12 semanas | 14 semanas |
| 8 h por semana | 9 semanas | 10 semanas |
| 10 h por semana | 7.2 semanas | 8 semanas |

Registrar horas reales al cerrar cada tarea. Tras el segundo sprint, recalcular el trabajo restante con el ritmo observado y revisar especialmente los analizadores de Vue y la integración MCP. Utilizar la reserva solo para imprevistos. Si se agota, actualizar la previsión antes de comprometer una fecha.

**Punto de partida.** El Sprint 1 dejó la matriz de aceptación, la configuración de TypeScript y el índice probado con datos sintéticos. El Sprint 2 incorporó el lector local y verificó la integridad de un proyecto ficticio después de leerlo. El Sprint 3 conectó el lector, los analizadores y el índice, y comprobó la resolución y las consultas desde disco. El Sprint 4 incorporó el resumen local, la selección por nombre y un almacén que mantiene vigente la última versión completa. El Sprint 5 conectó la sesión a MCP por `stdio` y verificó el informe Markdown de Reportes con su diagrama renderizado.

## 2. Épicas e historias de usuario

| Épica | Historia | Resultado que se demostrará |
|---|---|---|
| E1 · Consulta del grafo | HU-01 · Como desarrolladora, quiero saber quién importa una pantalla y qué módulos utiliza para elegir dónde empezar. | Dos consultas conservan la dirección y la línea originales. |
| E2 · Lectura local | HU-02 · Como responsable del repositorio, quiero limitar el análisis a la carpeta elegida para proteger el resto de mis archivos. | Un proyecto de prueba se analiza sin cambios ni exposición de datos excluidos. |
| E3 · Análisis de código | HU-03 · Como mantenedora, quiero seguir importaciones JS, TS y Vue para comprobar las relaciones directamente en el código. | El grafo se obtiene de archivos físicos y explica referencias pendientes. |
| E4 · Orientación y vigencia | HU-04 · Como nueva integrante, quiero identificar la entrada del proyecto y saber cuándo se analizó para interpretar los resultados. | El resumen distingue hechos e inferencias y una nueva versión sustituye a la anterior. |
| E5 · Integración MCP | HU-05 · Como usuaria de un agente, quiero explorar el proyecto desde la conversación para obtener un mapa verificable. | Un cliente descubre e invoca las cuatro herramientas. |
| E6 · Entrega reproducible | HU-06 · Como colaboradora, quiero instalar y repetir el análisis siguiendo una guía para compartirlo con mi equipo. | Una instalación limpia reproduce el informe y conserva las evidencias de aceptación. |

## 3. Calendario e hitos

Cada sprint corresponde a la épica e historia del mismo número. Las semanas reflejan el escenario base. Los hitos se alcanzan al demostrar el resultado.

| Sprint | Semanas | Hito | Demostración de cierre |
|---|---|---|---|
| S1 | 1–2 | M1 · Núcleo verificable | Una orden ejecuta la comprobación de tipos y las pruebas del índice sintético. |
| S2 | 3–4 | M2 · Inventario seguro | Se enumeran los cuatro archivos de CP-01 y se omite .env. Una ruta externa se rechaza. |
| S3 | 5–6 | M3 · Primera exploración real | Se detectan las dos relaciones de CP-01 desde disco, con las líneas 1 y 2 originales. |
| S4 | 7–8 | M4 · Sesión consultable | Tras retirar una importación y reanalizar, queda una sola relación y expira el identificador anterior. |
| S5 | 9–10 | M5 · Plugin conectado | Un cliente MCP genera el informe de Reportes.vue con el diagrama renderizado. |
| S6 | 11–12 | M6 · MVP local | Se completan los nueve casos de aceptación y se reproduce la instalación desde cero. |

## 4. Backlog técnico

Las dependencias indican qué tarea debe estar terminada para empezar otra. T01–T18 están completadas y los nueve casos de aceptación están aprobados para la entrega local 0.1.0. Las horas incluyen la verificación indicada.

| ID | Sprint | Trabajo y evidencia de cierre | Depende de | Horas |
|---|---|---|---|---:|
| T01 | S1 | Redactar TESTING_STRATEGY.md y convertir CP-01 a CP-09 en una matriz con datos, acción, resultado esperado y evidencia. | — | 3 |
| T02 | S1 | Crear proyecto Node.js y TypeScript estricto, configurar Vitest y registrar comandos de instalación, tipos y pruebas. | T01 | 3 |
| T03 | S1 | Incorporar el índice existente, corregir tipos y automatizar consultas entrantes, salientes, duplicados, ciclos y destinos ausentes. | T02 | 6 |
| T04 | S2 | Implementar RepositoryReader con raíz autorizada, rutas relativas, exclusiones y rechazo de enlaces simbólicos. | T02 | 5 |
| T05 | S2 | Crear inventario ordenado y diagnósticos de raíz inaccesible o archivo ilegible. Verificar recuentos y continuidad. | T04 | 4 |
| T06 | S2 | Comparar huellas antes y después de leer. Probar un secreto ficticio, un enlace externo y un script marcador que debe permanecer inactivo. | T05 | 3 |
| T07 | S3 | Extraer importaciones, reexportaciones y require literal en JS y TS. Probar posiciones y errores sintácticos. | T03, T05 | 4 |
| T08 | S3 | Procesar script y script setup de Vue. Comprobar línea y columna originales con declaraciones repetidas. | T07 | 4 |
| T09 | S3 | Resolver rutas exactas, extensiones e index. Clasificar paquetes, módulos nativos y ambigüedades. Conectar el índice y ejecutar CP-01 y CP-03 desde disco. | T06, T08 | 4 |
| T10 | S4 | Leer package.json sin ejecutarlo. Contrastar declaraciones e importaciones y justificar entradas con archivo y línea. | T09 | 4 |
| T11 | S4 | Resolver nombres repetidos y distinguir archivos ausentes, incompletos o sin vecinos. Verificar CP-04. | T09 | 3 |
| T12 | S4 | Implementar almacén en memoria, reemplazo atómico, escaneo ocupado, caducidad y reinicio. Probar que una raíz fallida conserva el índice anterior. | T10, T11 | 5 |
| T13 | S5 | Conectar MCP por stdio y registrar las tres herramientas de escaneo, resumen y dependencias. Validar respuestas contra los esquemas JSON. | T12 | 5 |
| T14 | S5 | Implementar generate_diagram con etiquetas escapadas, evidencias agrupadas y límites de respuesta. Renderizar casos con caracteres especiales. | T13 | 4 |
| T15 | S5 | Desde un cliente, descubrir las cuatro herramientas, invocarlas y generar Markdown de una sola versión. Probar errores, truncamiento e incertidumbre. | T14 | 3 |
| T16 | S6 | Ejecutar los nueve casos completos, incluidos reinicio, operación local sin red del servidor y revisión de registros. Guardar evidencia depurada por caso. | T15 | 5 |
| T17 | S6 | Corregir fallos y añadir pruebas de regresión. Repetir los casos afectados y confirmar que la suite completa pasa. | T16 | 4 |
| T18 | S6 | Documentar instalación, configuración del cliente probado y limitaciones. Repetir en carpeta limpia y preparar la entrega local versionada. | T17 | 3 |

**Verificación de T04 (14 de diciembre de 2026).** Con Node 24.18.0, `npm ci`, `npm run check` y `npm run demo` pasaron en una copia temporal en Ubuntu. Pasaron las 10 pruebas del grafo y las 7 del lector, incluida la del enlace simbólico de archivo. En Windows, `npm run check` aprobó 16 pruebas, incluida la unión de directorio, y omitió el enlace de archivo porque el sistema denegó su creación. Los casos completos de aceptación del producto siguen pendientes.

**Verificación de T05 (14 de diciembre de 2026).** Con Node 24.18.0, pasaron `npm ci`, `npm run check` y `npm run demo` en copias temporales. Ubuntu aprobó las 22 pruebas. Windows aprobó 18 y omitió tres casos POSIX y el enlace simbólico de archivo. El lector devolvió el mismo orden en dos inventarios, agrupó las exclusiones por motivo y permitió leer `main.ts` ante fallos aislados de permisos. La raíz desaparecida produjo `ROOT_UNAVAILABLE`.

**Verificación de T06 (14 de diciembre de 2026).** El lector enumeró los cuatro archivos de código de CP-01 y rechazó `.env`, el enlace externo y la ruta de ascenso. Coincidieron las huellas SHA-256 antes y después, los valores ficticios quedaron fuera de los resultados observados y el marcador no se creó. Con Node 24.18.0, pasaron `npm ci`, `npm run check` y `npm run demo` en Ubuntu y Windows. Ubuntu aprobó 23 pruebas. Windows aprobó 19 y omitió tres casos POSIX y el enlace simbólico de archivo. La verificación corresponde al lector y cierra el hito M2. La aceptación de CP-01 y CP-09 sigue pendiente en el producto integrado.

**Verificación de T07 (14 de diciembre de 2026).** Las seis pruebas del analizador verificaron declaraciones repetidas en una línea, archivos con CRLF, referencias de tipo, llamadas `require` calculadas y errores de sintaxis con línea y columna. Con Node 24.18.0, pasaron `npm ci`, `npm run check` y `npm run demo` en Ubuntu y Windows. Ubuntu aprobó 29 pruebas. Windows aprobó 25 y omitió cuatro pruebas del lector por las capacidades de la plataforma. En Windows también se ejecutó el analizador tras instalar solo las dependencias de producción con `npm ci --omit=dev`.

**Verificación de T08 (14 de diciembre de 2026).** Diez pruebas de Vue comprobaron la línea 2 de Reportes, las columnas de declaraciones repetidas, ambos bloques de script, los finales CRLF, los diagnósticos y la liberación del texto guardado por el compilador. Con Node 24.18.0, pasaron `npm ci`, `npm run check` y `npm run demo`. Ubuntu aprobó 39 pruebas y Windows aprobó 35 con cuatro casos del lector omitidos. En Windows también se ejecutó el analizador Vue con la instalación de producción `npm ci --omit=dev`.

**Verificación de T09 (14 de diciembre de 2026).** CP-01 y CP-03 se comprobaron desde disco contra el núcleo. Reportes conservó dos relaciones con las líneas 1 y 2 originales. El escenario de resolución conservó el empate con sus candidatos y distinguió módulos nativos, externos y referencias pendientes. En Ubuntu y Windows pasaron `npm ci`, `npm run check` y `npm run demo` con Node 24.18.0. Ubuntu aprobó 46 pruebas y Windows aprobó 42 con cuatro casos del lector omitidos. Se cierra M3. La aceptación del producto integrado sigue pendiente. [Pruebas de escaneo](../tests/integration/scan-repository.test.ts)

**Verificación de T10 (14 de diciembre de 2026).** CP-02 se comprobó desde disco contra el núcleo. Vue aparece declarado y observado, Express aparece declarado, y la entrada `main` cita la línea 2 de `package.json`. Al retirar esa declaración y renombrar el archivo convencional, el resumen emite `ENTRY_UNKNOWN`. Un manifiesto inválido mantiene los resultados del código y devuelve un diagnóstico depurado. Con Node 24.18.0 pasaron `npm ci`, `npm run check` y `npm run demo`. Ubuntu aprobó 53 pruebas y Windows aprobó 49 con cuatro casos del lector omitidos. [Pruebas del resumen](../tests/integration/project-overview.test.ts)

**Verificación de T11 (14 de diciembre de 2026).** CP-04 se comprobó desde disco contra el núcleo. `lista.ts` devuelve candidatos ordenados, `public/lista.ts` devuelve listas vacías con cobertura y una ruta ausente produce `FILE_NOT_FOUND`. `FILE_INCOMPLETE` acompañó las entradas conocidas de un archivo que falló al analizarse. La prueba del límite muestra candidatos con 100 coincidencias y pide la ruta completa con 101. Con Node 24.18.0 pasaron `npm ci`, `npm run check` y `npm run demo`. Ubuntu aprobó 58 pruebas y Windows aprobó 54 con cuatro casos del lector omitidos. [Pruebas desde disco](../tests/integration/scan-repository.test.ts)

**Verificación de T12 (14 de diciembre de 2026).** CP-07 se comprobó en una sesión local desde disco. Dos escaneos del mismo contenido conservaron las relaciones con identificadores nuevos. Al retirar la importación de `main.ts` quedó una relación y caducó la versión anterior. Una instancia de sesión con un almacén nuevo rechazó los identificadores previos. También se verificaron `SCAN_BUSY`, la consulta durante el reemplazo y la conservación del índice ante `ROOT_UNAVAILABLE` al abrir la raíz o durante la lectura. Con Node 24.18.0 pasaron `npm ci`, `npm run check` y `npm run demo`. Ubuntu aprobó 64 pruebas y Windows aprobó 60 con cuatro casos del lector omitidos. Se cierra M4. [Pruebas de sesión](../tests/integration/repository-session.test.ts)

**Verificación de T13 (14 de diciembre de 2026).** Un cliente MCP lanzó el servidor por `stdio`, descubrió las tres herramientas y consultó Reportes con el mismo `scanId`. Las pruebas validaron entradas y resultados contra los esquemas JSON, la equivalencia de `content` y `structuredContent`, los rechazos de acceso, los errores de vigencia, la desambiguación y el límite de 100 elementos con cobertura global. Con Node 24.18.0 pasaron `npm ci`, `npm run check` y `npm run demo`. Ubuntu aprobó 67 pruebas y Windows aprobó 63 con cuatro casos del lector omitidos. El inicio MCP también se verificó en Windows después de `npm ci --omit=dev`. [Pruebas de contrato](../tests/contract/mcp-stdio.test.ts)

**Verificación de T14 (14 de diciembre de 2026).** El cliente MCP descubrió cuatro herramientas. `generate_diagram` devolvió dos flechas para Reportes, con las dos declaraciones salientes agrupadas, respetó la dirección de la consulta y marcó los recortes a 50 relaciones y 100 evidencias. Mermaid CLI 12.2.0 y Chrome renderizaron tres SVG temporales. Reportes produjo tres nodos y dos flechas. La etiqueta con caracteres especiales se conservó como texto en un diagrama de dos nodos y una flecha. El archivo aislado produjo un nodo. Con Node 24.18.0 pasaron `npm ci`, `npm run check` y `npm run demo`. Ubuntu aprobó 72 pruebas y Windows aprobó 68 con cuatro casos del lector omitidos. [Pruebas de contrato](../tests/contract/mcp-stdio.test.ts)

**Verificación de T15 (14 de diciembre de 2026).** El cliente de terminal descubrió e invocó las cuatro herramientas por `stdio` y generó un informe con un único `scanId`. Las pruebas verificaron el reintento ante respuestas de otra versión, la desambiguación, el archivo ausente, el recorte y la incertidumbre. El caso Reportes conservó el inventario y el contenido de los archivos. Mermaid CLI 12.2.0 y Chrome renderizaron el bloque del informe en un SVG temporal con tres nodos y dos flechas. La flecha saliente conservó las evidencias de las líneas 2 y 3. Con Node 24.18.0 pasaron `npm ci`, `npm run check` y `npm run demo`. Ubuntu aprobó 80 pruebas y Windows aprobó 76 con cuatro casos del lector omitidos. Se cierra M5. Los nueve casos de aceptación del producto se ejecutarán en T16. [Pruebas del informe](../tests/integration/mcp-report.test.ts) · [Pruebas de consistencia](../tests/unit/report-client.test.ts)

**Verificación de T16 (14 de diciembre de 2026).** Se ejecutó la matriz sobre el servidor integrado. Windows renderizó ambos diagramas de CP-05 y Ubuntu verificó CP-09 con el servidor aislado de la red. CP-07 confirmó la expiración del índice tras cerrar y arrancar otro proceso. CP-08 quedó parcial tras comprobar las evidencias MCP y revisar el código ficticio. La prueba en un anfitrión conversacional se programó para T17. Con Node 24.18.0 pasaron `npm ci`, `npm run check` y `npm run demo`. Ubuntu aprobó 80 pruebas de desarrollo y Windows aprobó 76 con cuatro casos del lector omitidos. [Evidencia por caso](ACCEPTANCE_T16.md)

**Verificación de T17 (14 de diciembre de 2026).** Codex CLI 0.177.4 bloqueó las consultas bajo la política de aprobación para operaciones de escritura. Se añadieron las anotaciones MCP al catálogo y una prueba de regresión. La prueba conversacional completó CP-08 con las dos consultas en una sola versión y una lectura autorizada de `src/reportes.ts:1`. Se repitieron los nueve casos y todos aprobaron. Con Node 24.18.0 pasaron `npm ci`, `npm run check` y `npm run demo` en Ubuntu y Windows. La entrega local queda para T18. [Reejecución y evidencia](ACCEPTANCE_T16.md#reejecución-de-t17)

**Verificación de T18 (14 de diciembre de 2026).** Se preparó `codebase-explorer-0.1.0.zip` con el código, el archivo de bloqueo, las pruebas, la guía y el informe de Reportes generado por MCP. La entrega incluye un archivo SHA-256 para comprobar la integridad del ZIP. La instalación en carpetas recién extraídas aprobó `npm ci`, `npm run check` y `npm run demo` con Node 24.18.0 en Windows y Ubuntu 26.04 sobre WSL 2. El informe se reprodujo con las mismas evidencias. Pasaron los nueve casos de aceptación, incluidos el render de CP-05 y la conversación de CP-08 en Windows, y el servidor aislado de la red de CP-09 en Ubuntu. Se cierra M6. [Guía de instalación](INSTALLATION.md) · [Informe de ejemplo](REPORTES_EXAMPLE.md)

## 5. Cobertura de requisitos

Cada fila identifica las tareas responsables. T16 y T17 vuelven a verificar todo el conjunto antes de la entrega.

| Requisito | Tareas | Aceptación |
|---|---|---|
| RF-001 | T04, T05, T12, T13 | CP-01, CP-06 |
| RF-002 | T10, T13 | CP-02 |
| RF-003 | T10, T15 | CP-02 |
| RF-004 | T07, T08 | CP-01, CP-03 |
| RF-005 | T09 | CP-03 |
| RF-006 | T03, T09, T11, T13 | CP-01, CP-04 |
| RF-007 | T11, T13 | CP-04 |
| RF-008 | T14 | CP-05 |
| RF-009 | T15 | CP-05 |
| RF-010 | T12, T13 | CP-07 |
| RF-011 | T10, T15 | CP-02, CP-08 |
| RNF-001 | T04, T06 | CP-09 |
| RNF-002 | T04, T06 | CP-09 |
| RNF-003 | T04, T06, T13 | CP-09 |
| RNF-004 | T13, T16 | CP-09 |
| RNF-005 | T05, T07, T12 | CP-06 |
| RNF-006 | T03, T05, T12 | CP-07 |
| RNF-007 | T12 | CP-07 |

## 6. Definition of Done

Para cerrar una tarea técnica, comprobar lo siguiente.

- [ ] El comportamiento se puede reproducir mediante un comando o una secuencia documentada.
- [ ] La comprobación de tipos y las pruebas pertinentes pasan. Cuando aplica, hay un caso válido y otro de error.
- [ ] Se conserva el resultado esperado y el obtenido, con la versión probada y sin secretos.
- [ ] Los cambios de comportamiento están reflejados en la documentación y los esquemas correspondientes.
- [ ] Se anotaron horas reales, incidencias y dependencias que hayan cambiado.

**Criterio de entrega.** Los nueve casos deben pasar sobre la misma versión candidata. La entrega incluye el código, una guía para el cliente probado, un informe de ejemplo y el registro de pruebas. Si un caso falla, permanece abierto y se vuelve a ejecutar tras la corrección.

## 7. Riesgos y decisiones de alcance

| Señal | Respuesta |
|---|---|
| Vue devuelve líneas relativas al bloque script | Resolver el desplazamiento y probarlo antes de ampliar la resolución de módulos. |
| Un alias apunta a varios archivos | Devolver la ambigüedad con evidencia y evitar una relación falsa. |
| El cliente rechaza un esquema | Reproducir la llamada mínima, ajustar el adaptador y volver a validar los ejemplos. |
| El agente mezcla versiones o interpreta una respuesta recortada como completa | Revisar scanId y truncated antes de componer el informe y explicitar los límites. |
| El trabajo supera las horas disponibles | Revisar la estimación y mover la fecha prevista. Preservar los controles de privacidad y los casos de aceptación. |

Después del MVP se evaluarán la publicación externa, la compatibilidad con otros clientes, SQLite, los flujos HTTP y el análisis de impacto transitivo. Ninguna de estas ampliaciones está incluida en las 80 horas presupuestadas.
