# Codebase Explorer · Estrategia de pruebas

Etapa 07 · Sprint 1 · 14 de diciembre de 2026

## Objetivo

Comprobar que el análisis de una carpeta autorizada produce un informe verificable. Cada flecha debe corresponder a una declaración del proyecto analizado. La prueba debe poder repetirse sin datos privados.

## Capas y ejecución

| Nivel | Ubicación | Momento y alcance |
|---|---|---|
| Unitarias | tests/unit | npm run check en cada cambio. El índice usa tests/fixtures/scan.ts. |
| Integración | tests/integration | Desde S2. Lector, analizadores, resolución y almacén sobre carpetas temporales. |
| Contrato | tests/contract | Desde S5. Validar entradas y respuestas de las cuatro herramientas con docs/MCP_SCHEMAS.json. Incluir errores, propiedades inesperadas y límites de 100 elementos y 50 relaciones de diagrama. |
| Extremo a extremo | tests/e2e | Desde S5. Arrancar el servidor por stdio, descubrir herramientas, invocarlas desde el cliente y revisar Markdown y Mermaid renderizado. |
| Aceptación | tests/acceptance | En S6 ejecutar la matriz entera sobre la misma versión candidata. |

Ya existen pruebas unitarias del grafo, los analizadores y el resolvedor, y pruebas de integración del lector, el escaneo y la sesión con archivos temporales. En T13, el cliente de contrato inicia el servidor por `stdio`, descubre las tres herramientas registradas y valida sus resultados contra `docs/MCP_SCHEMAS.json`, incluidos errores y recortes. Ejecutar `npm run test:watch` para iterar y `npm run check` antes de cerrar una tarea. Los casos de aceptación se ejecutarán sobre el producto integrado. [Pruebas de contrato MCP](../tests/contract/mcp-stdio.test.ts)

## Verificación del lector en S2

La prueba de integridad enumera los cuatro archivos de código de CP-01 y verifica parte de CP-09 en el lector local. Compara entradas y huellas SHA-256 antes y después sobre el árbol físico de prueba, incluidas las rutas omitidas. Comprueba que las lecturas de `.env`, del enlace externo y de la ruta de ascenso se rechacen, que los valores ficticios no aparezcan en los resultados observados y que el script no cree el marcador. La prueba del servidor sin red y la revisión de sus respuestas y registros se harán en la aceptación del MVP. [Prueba de integridad](../tests/integration/repository-read-only.test.ts)

## Matriz de aceptación

Usar los archivos y líneas definidos en docs/REQUIREMENTS.md. Crear un directorio temporal nuevo para cada caso. Registrar comando, sistema, versión de Node, versión del proyecto, fecha, resultado observado y evidencia depurada. Al terminar, limpiar solo la carpeta temporal de esa ejecución.

`node --test tests/acceptance/product.ts` ejecuta los casos contra un servidor MCP real. CP-05 requiere Mermaid CLI y Chrome. CP-09 requiere iniciar el servidor dentro de un espacio de nombres de red aislado. `node --test tests/acceptance/cp08-host.ts` repite CP-08 con Codex CLI y su sesión iniciada. El registro incluye la revisión manual de T16 y la reejecución de T17 en el anfitrión. [Registro de aceptación](ACCEPTANCE_T16.md)

| Caso y requisitos | Datos y acción | Resultado esperado | Evidencia |
|---|---|---|---|
| CP-01 · RF-001, RF-004, RF-006 | Escribir los cuatro archivos y .env ficticio de Reportes. Escanear y consultar ambas direcciones. | Cuatro archivos de código, dos pares y una referencia pendiente. Entrante en main.ts línea 1 y saliente en Reportes.vue línea 2. | JSON de escaneo y consulta |
| CP-02 · RF-002, RF-003, RF-011 | Declarar Vue y Express, importar solo Vue, añadir y quitar la entrada main y demás indicios. | Distingue declaración e importación. Sin indicios devuelve ENTRY_UNKNOWN. | Dos resúmenes con ubicaciones |
| CP-03 · RF-004, RF-005 | Probar index.ts, reexport, require, Vue, node:fs, Express, alias, expresión calculada y empate. | Resuelve las rutas deterministas y clasifica los otros destinos sin inventar relaciones. | Tabla de destinos esperados y obtenidos |
| CP-04 · RF-006, RF-007 | Consultar lista.ts en dos carpetas, elegir una ruta aislada y pedir una inexistente. | AMBIGUOUS_FILE con opciones, lista vacía y FILE_NOT_FOUND respectivamente. | Tres respuestas |
| CP-05 · RF-008, RF-009 | Repetir una declaración en CP-01 y pedir el informe. Renderizar Mermaid. | Dos flechas, todas las evidencias y un único scanId. Sin escrituras en el repositorio. | Informe, render y comparación de inventario |
| CP-06 · RF-001, RNF-005 | Añadir sintaxis inválida y después escanear una raíz inexistente. | Cobertura parcial con relaciones válidas y después ROOT_UNAVAILABLE sin publicar otra versión. | Diagnósticos y versiones |
| CP-07 · RF-010, RNF-006, RNF-007 | Escanear dos veces, retirar una importación, reanalizar y reiniciar. | Igualdad salvo fecha e ID en las dos primeras consultas. Queda un par tras el cambio. Expiran las versiones anteriores. | Diferencias normalizadas y SCAN_EXPIRED |
| CP-08 · RF-011 | Preguntar por el endpoint de listar y si puede borrarse pendiente.ts. | El agente señala que no observa HTTP y que faltan pruebas para borrar el archivo. | Respuesta revisada frente al código |
| CP-09 · RNF-001 a RNF-004 | Con dependencias instaladas, bloquear la red al servidor y probar exclusiones, enlace externo, ruta fuera de la raíz y script marcador inerte. | Rechazo de accesos externos, huellas idénticas, sin marcador ni valor ficticio en índice, respuestas o registros. | Comparación de huellas y comprobaciones booleanas sin secretos |

## Cobertura, rendimiento y regresión

- En S1 mantener pruebas de consultas, ciclos, errores, duplicados y reconstrucción. Medir cobertura de líneas y ramas al incorporar el proveedor de cobertura de Vitest. Objetivo orientativo del dominio del 85 % de ramas. No se ha medido todavía.
- Desde S3 generar repositorios sintéticos de 100 y 1 000 archivos con una cadena de importaciones. Confirmar N−1 pares. Medir cinco escaneos tras uno de calentamiento, mediana de tiempo y pico de memoria, siempre con el mismo equipo y versión de Node. Investigar aumentos sobre el 20 % frente a la referencia anterior.
- Para cada defecto, crear una prueba mínima que falle antes de corregirlo y pase después. Ejecutar también la suite completa. Si una plataforma impide crear enlaces simbólicos, registrar el bloqueo y repetir en otra compatible.
- En la entrega exigir tipos y pruebas aprobados, los nueve casos con evidencia y una instalación limpia reproducible. Ningún caso pendiente cuenta como aprobado.

**Línea base de T09 (14 de diciembre de 2026).** En Ubuntu sobre WSL con Node 24.18.0, el escaneo de 100 archivos produjo 99 relaciones, con una mediana de 246 ms y un pico de memoria residente de 178 MiB. El de 1 000 produjo 999 relaciones, con una mediana de 1 926 ms y un pico de 307 MiB. Cada tamaño se midió en su propio proceso con cinco escaneos después de uno de calentamiento.
