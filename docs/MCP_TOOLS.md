# Codebase Explorer · Contratos MCP

Borrador 0.1 · 14 de diciembre de 2026 · Etapa 04

El cliente llama primero a scan_repository y conserva el scanId. Las otras tres herramientas consultan esa versión del proyecto en cualquier orden. Para elaborar un informe, el agente combina únicamente respuestas del mismo análisis.

Los esquemas completos de entrada y salida están en `docs/MCP_SCHEMAS.json`. El servidor registra por `stdio` las cuatro definiciones del campo `tools`. Los ejemplos usan el proyecto ficticio CP-01 de REQUIREMENTS. Cada par muestra `params.arguments` y `result.structuredContent`.

## 1. Convenciones comunes

- Transporte local por stdio. El cliente usa tools/list para descubrir herramientas y tools/call para invocarlas. La salida estándar se reserva para mensajes del protocolo.
- Las cuatro herramientas anuncian `openWorldHint: false`. Las consultas anuncian `readOnlyHint: true` porque leen el índice vigente. `scan_repository` anuncia `readOnlyHint: false` porque publica una nueva versión del índice en memoria. El escaneo abre los archivos del repositorio en modo de solo lectura. El anfitrión aplica su propia política de aprobación. [Anotaciones MCP](https://modelcontextprotocol.io/specification/2025-11-25/schema#toolannotations)
- Cada respuesta exitosa lleva ok, scanId, scannedAt en UTC, coverage, warnings y truncated. La fecha corresponde al escaneo. Los cambios posteriores requieren otro escaneo.
- La cobertura es global. analyzed cuenta archivos de código procesados, failed los que fallaron, excluded agrupa omisiones y unresolved cuenta declaraciones sin destino resuelto. Una advertencia global puede estar fuera del archivo consultado.
- Las rutas usan / y son relativas a la carpeta escaneada, salvo path y root, relativos a la raíz autorizada al iniciar el servidor. El adaptador rechaza rutas absolutas, segmentos .., enlaces simbólicos y accesos a archivos excluidos.
- Los campos adicionales se rechazan. Los valores predeterminados los aplica el adaptador al recibir argumentos omitidos. Las líneas empiezan en 1.
- Propuesta para el MVP: máximo de 100 elementos por lista y 50 relaciones por diagrama. Ordenar por ruta y línea antes de recortar. Si falta información por esos límites, devolver truncated=true, conservar recuentos globales y advertir en el informe. Para un diagrama se seleccionan primero las relaciones y se generan las flechas a partir de esa selección. Sin paginación en esta versión.
- El resultado MCP incluye content con un bloque de texto que serializa el mismo objeto de structuredContent. isError equivale a la negación de ok. Los errores del protocolo quedan fuera de este formato.

## 2. Ejemplo de invocación completa

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "scan_repository",
    "arguments": {}
  }
}
```

## 3. scan_repository

Analiza una carpeta autorizada y publica un índice de sesión.

path es opcional y por defecto vale ".". Una subcarpeta cambia el origen de las rutas del índice. Solo se admite un escaneo activo por sesión. Al publicar un índice nuevo expira el anterior. Si la raíz falla se conserva la versión previa. Los fallos aislados producen una respuesta parcial. internalEdges cuenta pares únicos de archivos internos.

**Argumentos**

```json
{}
```

**Resultado estructurado**

```json
{
  "ok": true,
  "scanId": "scan-01",
  "scannedAt": "2026-12-14T16:00:00Z",
  "coverage": {
    "analyzed": 4,
    "failed": 0,
    "excluded": [
      {
        "reason": "sensitive",
        "count": 1
      }
    ],
    "unresolved": 1
  },
  "warnings": [
    {
      "code": "UNRESOLVED",
      "file": "src/pendiente.ts",
      "line": 1
    }
  ],
  "truncated": false,
  "root": ".",
  "internalEdges": 2
}
```

## 4. get_project_overview

Resume tecnologías, carpetas y posibles puntos de entrada.

scanId es obligatorio. folders enumera carpetas relativas. technologies distingue declaraciones en package.json de importaciones observadas mediante basis. Si existe evidencia de ambos tipos se devuelven ambas. entries conserva el motivo y la ubicación. Si no hay indicios, devolver una lista vacía y la advertencia ENTRY_UNKNOWN. El agente debe comunicar la incertidumbre.

**Argumentos**

```json
{
  "scanId": "scan-01"
}
```

**Resultado estructurado**

```json
{
  "ok": true,
  "scanId": "scan-01",
  "scannedAt": "2026-12-14T16:00:00Z",
  "coverage": {
    "analyzed": 4,
    "failed": 0,
    "excluded": [
      {
        "reason": "sensitive",
        "count": 1
      }
    ],
    "unresolved": 1
  },
  "warnings": [
    {
      "code": "UNRESOLVED",
      "file": "src/pendiente.ts",
      "line": 1
    }
  ],
  "truncated": false,
  "folders": [
    "src"
  ],
  "technologies": [],
  "entries": [
    {
      "file": "src/main.ts",
      "confidence": "inferred",
      "reason": "Nombre convencional y referencia a la pantalla",
      "at": {
        "file": "src/main.ts",
        "line": 1
      }
    }
  ]
}
```

## 5. get_dependencies

Consulta referencias directas de un archivo en una o ambas direcciones.

scanId y file son obligatorios. file admite una ruta relativa o un nombre único y conserva las mayúsculas originales. El prefijo `./` permite seleccionar un archivo de la raíz cuando su nombre coincide con otros. direction es opcional y acepta incoming, outgoing o both, su valor predeterminado. Cada edge conserva el sentido original y sus declaraciones en source. other recoge referencias salientes a paquetes, módulos nativos o destinos pendientes. Solo aparece vacío en consultas exclusivamente entrantes o cuando no hay tales referencias. Un archivo válido sin vecinos devuelve listas vacías. Si falló el análisis de ese archivo, advertir FILE_INCOMPLETE y conservar las entradas conocidas.

**Argumentos**

```json
{
  "scanId": "scan-01",
  "file": "src/Reportes.vue",
  "direction": "both"
}
```

**Resultado estructurado**

```json
{
  "ok": true,
  "scanId": "scan-01",
  "scannedAt": "2026-12-14T16:00:00Z",
  "coverage": {
    "analyzed": 4,
    "failed": 0,
    "excluded": [
      {
        "reason": "sensitive",
        "count": 1
      }
    ],
    "unresolved": 1
  },
  "warnings": [
    {
      "code": "UNRESOLVED",
      "file": "src/pendiente.ts",
      "line": 1
    }
  ],
  "truncated": false,
  "file": "src/Reportes.vue",
  "edges": [
    {
      "source": "src/main.ts",
      "target": "src/Reportes.vue",
      "evidence": [
        {
          "line": 1,
          "kind": "import"
        }
      ]
    },
    {
      "source": "src/Reportes.vue",
      "target": "src/reportes.ts",
      "evidence": [
        {
          "line": 2,
          "kind": "import"
        }
      ]
    }
  ],
  "other": []
}
```

## 6. generate_diagram

Representa las dependencias internas directas de un archivo en Mermaid.

Usa los mismos parámetros y reglas de selección que `get_dependencies`. Cada flecha corresponde a un par `source` y `target`, con las ubicaciones de sus declaraciones en `edges`. El caso de uso selecciona hasta 50 relaciones ordenadas y hasta 100 evidencias por relación, y genera Mermaid a partir de esa misma selección. Las etiquetas usan entidades de Mermaid para la puntuación especial y los nodos tienen identificadores generados. Un archivo sin relaciones internas se representa con un solo nodo. [Etiquetas de Mermaid](https://mermaid.js.org/syntax/flowchart.html#entity-codes-to-escape-characters)

**Argumentos**

```json
{
  "scanId": "scan-01",
  "file": "src/Reportes.vue"
}
```

**Resultado estructurado**

```json
{
  "ok": true,
  "scanId": "scan-01",
  "scannedAt": "2026-12-14T16:00:00Z",
  "coverage": {
    "analyzed": 4,
    "failed": 0,
    "excluded": [
      {
        "reason": "sensitive",
        "count": 1
      }
    ],
    "unresolved": 1
  },
  "warnings": [
    {
      "code": "UNRESOLVED",
      "file": "src/pendiente.ts",
      "line": 1
    }
  ],
  "truncated": false,
  "file": "src/Reportes.vue",
  "mermaid": "flowchart TD\n  A[\"src/main.ts\"] --> B[\"src/Reportes.vue\"]\n  B --> C[\"src/reportes.ts\"]",
  "edges": [
    {
      "source": "src/main.ts",
      "target": "src/Reportes.vue",
      "evidence": [
        {
          "line": 1,
          "kind": "import"
        }
      ]
    },
    {
      "source": "src/Reportes.vue",
      "target": "src/reportes.ts",
      "evidence": [
        {
          "line": 2,
          "kind": "import"
        }
      ]
    }
  ]
}
```

## 7. Errores y recuperación

Una llamada JSON-RPC mal formada o una herramienta desconocida se gestiona en el protocolo. Para errores de ejecución, el adaptador devuelve isError=true y el objeto estructurado siguiente. Este ejemplo usa el caso CP-04.

```json
{
  "ok": false,
  "error": {
    "code": "AMBIGUOUS_FILE",
    "message": "Selecciona una ruta relativa.",
    "candidates": [
      "admin/lista.ts",
      "public/lista.ts"
    ]
  }
}
```

| Código | Acción del cliente |
|---|---|
| INVALID_ARGUMENT | Corregir tipo, valor o campos según el esquema. |
| ACCESS_DENIED | Elegir una ruta permitida sin revelar la ubicación externa. |
| ROOT_UNAVAILABLE | Revisar la carpeta y volver a escanear. |
| SCAN_BUSY | Esperar a que termine la operación activa. |
| SCAN_EXPIRED | Usar el identificador vigente o iniciar un análisis nuevo. |
| FILE_NOT_FOUND | Consultar una ruta inventariada. |
| AMBIGUOUS_FILE | Mostrar candidates y esperar la elección del usuario. Si excede 100 coincidencias, pedir la ruta completa sin enumerarlas. |
| INTERNAL_ERROR | Devolver un mensaje depurado y registrar solo el código del fallo. |

El servidor no devuelve trazas, valores de configuración ni el texto completo del archivo. La capacidad de analizar sin red se refiere al servidor local.

## 8. Verificación previa a la implementación

1. Validar cada par de argumentos y resultado contra sus esquemas. Rechazar campos inesperados, direcciones desconocidas y consultas sin scanId.
2. En la integración, comprobar que el overview, las consultas y el diagrama conservan la misma versión. Verificar que las relaciones del diagrama coinciden con la selección interna de la consulta.
3. Probar en el cliente el manejo de resultados parciales, nombres repetidos, expiración y reinicio. Comprobar que content y structuredContent representan el mismo objeto.
4. Renderizar Mermaid con nombres que incluyan caracteres especiales y verificar que las etiquetas no alteren el grafo.

Los esquemas validan la forma de los mensajes. Los límites, permisos, vigencia y correspondencia entre flechas y evidencias se comprueban en ejecución.

Referencia de protocolo utilizada para el diseño — [MCP, Tools, revisión 2025-11-25](https://modelcontextprotocol.io/specification/2025-11-25/server/tools). Las cuatro herramientas, los códigos de aplicación y los límites son decisiones de Codebase Explorer.
