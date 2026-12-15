# Codebase Explorer

Trabaja en español. Sugey está aprendiendo MCP. Explica el objetivo y las decisiones con ejemplos del proyecto. Si pide guía, deja espacio para que escriba código. Si pide implementar, realiza el cambio y pruébalo.

## Inicio

- Consulta docs/ROADMAP.md y los archivos actuales antes de decidir qué falta. Al preparar este paquete terminó S1 y la siguiente tarea era T04.
- Usa docs/ARCHITECTURE.md para los límites entre capas, docs/REQUIREMENTS.md y docs/TESTING_STRATEGY.md para los criterios. Los contratos están en docs/MCP_TOOLS.md y docs/MCP_SCHEMAS.json.
- El núcleo está en src/domain/graph.ts. La demo usa datos ficticios de tests/fixtures/scan.ts. No presupongas que ya existe un servidor MCP.
- Usa Node 24, npm ci, npm run check y npm run demo. Indica qué verificaste y qué queda pendiente.

## Desarrollo

- Mantén el dominio independiente de Node, MCP y el sistema de archivos. Define puertos en src/application/ports y adaptadores en src/adapters/out.
- Para T04, empieza con una prueba de integración en una carpeta temporal que contenga main.ts y .env ficticio. Comprueba la exclusión antes de ampliar el inventario. Cubre también rutas externas y enlaces simbólicos.
- El lector del producto opera en modo de solo lectura dentro de la raíz autorizada. No ejecutes scripts del repositorio analizado ni expongas secretos en diagnósticos.
- Conserva los cambios locales del usuario. Distingue las pruebas del índice de los nueve casos de aceptación del producto.
