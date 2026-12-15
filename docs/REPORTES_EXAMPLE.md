# Informe de Codebase Explorer

## Alcance

- Carpeta analizada dentro de la raíz autorizada `.`
- Archivo `src/Reportes.vue`
- Análisis `55f963c8-e8fb-468e-a427-c356ebc017d7` del `2026-12-14T22:42:07.689Z` (UTC)

## Cobertura

- Archivos analizados: 4
- Archivos con fallos: 0
- Relaciones internas del repositorio: 2
- Referencias sin resolver en el repositorio: 1

- Exclusiones por `sensitive`: 1

## Guía de lectura

Empieza por el punto de entrada y sigue las flechas desde el archivo que declara la referencia hasta su destino. Cada ubicación usa la numeración de líneas del archivo original.

- Carpeta `src`

- Entrada inferida `src/main.ts` · `Nombre convencional del archivo` en `src/main.ts:1`

El resumen devuelve una lista vacía de tecnologías.

## Diagrama de relaciones internas directas

2 relaciones devueltas por la consulta y 2 flechas en el diagrama.

```mermaid
flowchart TD
  n0["src/Reportes.vue"]
  n1["src/main.ts"]
  n2["src/reportes.ts"]
  n1 --> n0
  n0 --> n2
```

## Evidencias de las flechas

- `src/main.ts` → `src/Reportes.vue` · `import` en `src/main.ts:1`
- `src/Reportes.vue` → `src/reportes.ts` · `import` en `src/Reportes.vue:2`

## Otras referencias del archivo

La consulta devuelve cero referencias externas, nativas o pendientes para este archivo.

## Limitaciones

El análisis estático confirma declaraciones y resoluciones observadas. El uso en ejecución, las llamadas HTTP y la posibilidad de eliminar archivos quedan sin determinar con estas evidencias. Vuelve a escanear si el código cambia.

Las herramientas no marcaron recortes.

- `UNRESOLVED` en `src/pendiente.ts:1`
