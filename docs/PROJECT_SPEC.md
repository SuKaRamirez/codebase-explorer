# Codebase Explorer
## Especificación del producto · Borrador 0.1 · 14 de diciembre de 2026

**Objetivo.** Ayudar a una desarrolladora que acaba de abrir un repositorio a decidir qué archivos leer primero y entender cómo se conectan. Cada conclusión debe poder comprobarse en el código.

**Pregunta que define la primera versión**

> Quiero modificar la pantalla de reportes. ¿Dónde empiezo, qué archivos utiliza y cuáles dependen de ella?

## 1. Usuarios y resultados

| Usuario | Necesidad | Resultado útil |
|---|---|---|
| Desarrolladora nueva | Orientarse sin conocer la estructura | Guía de lectura con puntos de entrada y motivos |
| Responsable de mantenimiento | Revisar un cambio | Lista de dependencias directas e inversas con líneas de origen |
| Equipo técnico | Compartir lo aprendido | Informe Markdown con un diagrama Mermaid reproducible |

## 2. Recorrido principal

1. El usuario indica una carpeta local autorizada y, opcionalmente, el archivo que quiere explorar.
2. El servidor MCP revisa los manifiestos y archivos compatibles sin ejecutar el proyecto. Informa qué pudo analizar y qué omitió.
3. El agente presenta las tecnologías detectadas y propone por dónde empezar. Si hay varios puntos de entrada, explica la evidencia de cada candidato.
4. Al seleccionar un archivo, el usuario ve qué módulos importa y qué otros módulos lo importan. Puede seguir una conexión para explorar otro archivo.
5. El agente devuelve un resumen Markdown con el diagrama y sus referencias. Guardarlo en el repositorio requiere una petición explícita.

## 3. Alcance del MVP

| Capacidad | Compromiso de la primera versión |
|---|---|
| Repositorio | Una raíz local por análisis. El índice permanece en memoria durante la sesión. |
| Lenguajes | JavaScript y TypeScript en archivos .js y .ts. En .vue se analizan los bloques script y script setup escritos en esos lenguajes. |
| Tecnologías | Leer package.json y contrastar dependencias declaradas con importaciones observadas. Priorizar Vue y Express. |
| Relaciones | Resolver importaciones y reexportaciones estáticas relativas, además de require con una ruta literal. Probar extensiones compatibles y archivos index. |
| Consultas | Mostrar relaciones directas en ambos sentidos. Distinguir paquetes externos, módulos internos y rutas sin resolver. |
| Visualización | Una flecha A → B indica que A importa o reexporta B. La vista inicial se limita al archivo elegido y sus vecinos directos. |
| Actualización | Un nuevo escaneo reemplaza el índice anterior. Mostrar la fecha de análisis y advertir que puede quedar desactualizado. |

Los alias sin configuración compatible, las rutas calculadas y las referencias implícitas de plantillas quedan como limitaciones visibles. La ausencia de referencias detectadas no basta para declarar que un archivo está en desuso.

## 4. Evidencia y límites de las conclusiones

| Nivel | Ejemplo | Respaldo requerido |
|---|---|---|
| Confirmado | Reportes.vue importa reportes.ts | Ruta relativa y línea de la importación |
| Inferido | Reportes.vue podría ser la pantalla principal del módulo | Indicios citados y explicación breve |
| Desconocido | Qué endpoint recibe la solicitud durante la ejecución | Qué evidencia falta y dónde buscarla |

Un paquete declarado en el manifiesto confirma su declaración. Para afirmar que un módulo lo importa se necesita la referencia correspondiente. El grafo describe relaciones estáticas. La ejecución real y el impacto funcional requieren validación adicional.

## 5. Diseño técnico propuesto

El núcleo en TypeScript sobre Node.js construye un índice de archivos y relaciones. El servidor MCP expone ese índice a agentes compatibles. El agente redacta explicaciones usando la evidencia devuelta. El análisis básico debe funcionar sin contratar una API adicional de IA.

| Herramienta inicial | Entrada | Salida |
|---|---|---|
| scan_repository | Carpeta autorizada | Identificador de análisis, cobertura y advertencias |
| get_project_overview | Identificador | Tecnologías, estructura y puntos de entrada candidatos |
| get_dependencies | Identificador, archivo y dirección | Archivos relacionados, tipo de relación y evidencia |
| generate_diagram | Identificador y archivo | Mermaid y lista de referencias por conexión |

El informe Markdown se compone con estas respuestas. El protocolo permite reutilizar el núcleo. Cada cliente deberá probarse por separado antes de anunciar compatibilidad.

## 6. Privacidad y manejo de errores

- Trabajar en modo de solo lectura. Evitar ejecutar scripts, instalar dependencias o cargar configuraciones ejecutables del proyecto.
- Excluir .git, node_modules, dist, build, coverage, archivos .env*, claves privadas y credenciales conocidas. Rechazar rutas fuera de la raíz y omitir enlaces simbólicos.
- Procesar localmente. Devolver al agente únicamente los metadatos y referencias necesarios, sin volcar archivos completos ni valores secretos. El agente podría procesar sus respuestas fuera del equipo.
- Si un archivo falla, continuar con los demás y señalar la cobertura parcial. Si la raíz es inaccesible, detener el análisis con un mensaje preciso.
- Si dos archivos coinciden con una búsqueda por nombre, ofrecer sus rutas para que el usuario elija.

## 7. Prueba de aceptación de extremo a extremo

Usar un proyecto ficticio inspirado en AquaTrack. Las rutas y líneas siguientes forman parte de la prueba.

| Archivo | Contenido relevante |
|---|---|
| src/main.ts | Línea 1 — import Reportes from './Reportes.vue' |
| src/Reportes.vue | Línea 1 — apertura de script setup en TypeScript. Línea 2 — import { listar } from './reportes'. Línea 3 — cierre de script. |
| src/reportes.ts | Línea 1 — export const listar = () => [] |
| src/pendiente.ts | Línea 1 — import './faltante' |
| .env | Valor ficticio de control que debe quedar excluido |

Al consultar src/Reportes.vue en ambas direcciones, se espera este resultado.

```mermaid
flowchart TD
    A["src/main.ts"] --> B["src/Reportes.vue"]
    B --> C["src/reportes.ts"]
```

**Criterios para considerar listo el MVP**

- [ ] Detecta los cuatro archivos de código y las dos relaciones internas resueltas.
- [ ] Cita main.ts en la línea 1 y Reportes.vue en la línea 2, conservando la numeración original del componente.
- [ ] Informa la ruta faltante de pendiente.ts sin inventar un nodo resuelto.
- [ ] El valor de control de .env queda fuera del índice, las respuestas y los registros.
- [ ] El diagrama se renderiza y coincide con las relaciones del informe.
- [ ] Al quitar la importación de main.ts y volver a escanear, desaparece la relación anterior.
- [ ] Una consulta fuera de la raíz se rechaza y el proyecto permanece intacto.

## 8. Evolución prevista

1. **Flujos funcionales.** Rastrear llamadas entre funciones, rutas Express, peticiones HTTP y consultas SQL. Señalar los saltos que requieran confirmación.
2. **Análisis de impacto.** Recorrer dependencias indirectas, identificar ciclos y sugerir pruebas para revisar un cambio.
3. **Persistencia.** Evaluar SQLite y actualización incremental con Git cuando el tiempo de escaneo lo justifique.
4. **Exploración visual.** Incorporar navegación interactiva y ampliar el soporte a otros lenguajes y repositorios.

## 9. Próximo entregable

REQUIREMENTS.md traducirá el recorrido y los criterios anteriores en requisitos funcionales y no funcionales identificables. La primera tarea de implementación será resolver una importación entre dos archivos locales y comprobar su referencia inversa antes de conectar el núcleo a MCP.
