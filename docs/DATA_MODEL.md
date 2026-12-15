# Codebase Explorer · Modelo de datos

Etapa 05 · Borrador 0.1 · 14 de diciembre de 2026

**Unidad de análisis.** Cada Scan representa una versión de una carpeta. Dentro de esa versión, la ruta relativa identifica al archivo. Dos escaneos pueden contener src/main.ts con relaciones distintas. El MVP publica una sola versión por sesión y descarta la anterior al reemplazarla.

## 1. Modelo lógico

```mermaid
erDiagram
    Repository ||--o{ Scan : agrupa
    Scan ||--o{ SourceFile : inventaria
    Scan ||--o{ Diagnostic : registra
    Scan ||--o{ Exclusion : resume
    SourceFile ||--o{ Dependency : origen
    SourceFile ||--o{ Dependency : destino
    Dependency ||--|{ Evidence : documenta
    SourceFile ||--o{ OtherReference : menciona
    SourceFile ||--o{ Technology : acredita
    SourceFile ||--o{ Entry : candidato
    SourceFile ||--o{ Entry : evidencia
    Repository {
        string id PK
        string root
    }
    Scan {
        string scanId PK
        string repositoryId FK
        datetime scannedAt
    }
    SourceFile {
        string scanId PK,FK
        string path PK
        string kind
        string status
    }
    Dependency {
        string scanId PK,FK
        string source PK,FK
        string target PK,FK
    }
    Evidence {
        string scanId PK,FK
        string source PK,FK
        string target FK
        int line PK
        int column PK
        string kind
    }
    OtherReference {
        string scanId PK,FK
        string source PK,FK
        int line PK
        int column PK
        string category
        string name
    }
    Technology {
        string name
        string basis
        string file FK
        int line
        string scanId FK
    }
    Entry {
        string file FK
        string confidence
        string reason
        string evidenceFile FK
        int line
        string scanId FK
    }
    Diagnostic {
        string scanId FK
        string code
        string file
        int line
    }
    Exclusion {
        string scanId PK,FK
        string reason PK
        int count
    }
```

La doble relación con SourceFile representa dos papeles distintos. En Dependency, un archivo importa y otro recibe la referencia. En Entry, el candidato puede ser src/main.ts y la evidencia puede estar en package.json. El diagrama representa múltiples escaneos posibles a lo largo del tiempo. No presupone historial disponible en el MVP.

## 2. Diccionario e integridad

El archivo TypeScript agrupa las colecciones dentro de Scan. Esa pertenencia sustituye la repetición de scanId en cada objeto. Las claves compuestas del diagrama explican cómo preservar la identidad si se añade almacenamiento relacional.

| Entidad | Identidad y reglas |
|---|---|
| Repository | id opaco de sesión. root es relativa a la raíz autorizada. La ruta absoluta queda en el lector. |
| Scan | scanId único en la sesión y scannedAt en UTC. Se publica tras validar las relaciones. |
| SourceFile | Una ruta por versión, con separadores / y mayúsculas originales. kind admite js, ts, vue o manifest. status admite analyzed o failed. Un manifiesto aporta evidencia y queda fuera del recuento de código. |
| Dependency | Un par dirigido source–target por versión. Ambos extremos deben existir en el inventario de código. Los ciclos son válidos. |
| Evidence | Al menos una declaración por par. Línea y columna originales desde 1. kind admite import, reexport o require. La columna diferencia declaraciones en la misma línea. |
| OtherReference | Referencia native, external o unresolved. name es opcional y se omite si contiene una expresión o información sensible. No crea nodos ficticios. |
| Technology | Observación única por paquete, base, archivo y línea. `declared` cita la clave del paquete en el manifiesto y `imported` cita la referencia en el código. Ambas bases pueden coexistir. Las referencias a subrutas se agrupan por su paquete. El tipo Location agrupa file y line en at. |
| Entry | Identidad por candidato y ubicación de la evidencia. confidence admite confirmed o inferred. Una entrada desconocida se comunica con lista vacía y diagnóstico ENTRY_UNKNOWN. |
| Diagnostic | Código depurado y ubicación opcional con ruta, línea y columna. Puede ser global. Ante un empate entre archivos, el escaneo interno conserva sus rutas relativas como candidatos. Se agrupan diagnósticos con el mismo código, ubicación y candidatos. |
| Exclusion | Un recuento entero no negativo por motivo. No registrar rutas de secretos. En TypeScript corresponde a Scan.excluded. |

**Restricción compartida.** Una posición de origen se identifica por archivo, línea y columna dentro del escaneo. Corresponde a Evidence o a OtherReference de forma excluyente. Una importación con varios símbolos se cuenta una vez por declaración.

## 3. Ejemplo de AquaTrack · CP-01

| Origen | Destino | Evidencia | Clasificación |
|---|---|---|---|
| src/main.ts | src/Reportes.vue | Línea 1 | Interna |
| src/Reportes.vue | src/reportes.ts | Línea 2 | Interna |
| src/pendiente.ts | Sin resolver | Línea 1 | OtherReference |

El cuarto archivo, src/reportes.ts, existe aunque no tenga salidas. El resultado contiene cuatro archivos analizados, dos pares internos, una referencia pendiente y una exclusión sensible. Una segunda declaración desde Reportes.vue hacia reportes.ts aumenta las evidencias de ese par y mantiene las dos flechas totales.

## 4. Índice y contratos MCP

buildIndex copia el escaneo y construye dos mapas con referencias a los mismos pares. incoming agrupa por destino y outgoing por origen. La consulta both une ambos conjuntos y evita repetir una autorreferencia. Se ordena por origen y destino ignorando inicialmente las mayúsculas y usando el nombre original para desempatar. La identidad siempre distingue mayúsculas.

| Herramienta | Proyección |
|---|---|
| scan_repository | Identificador, fecha, raíz, número de pares únicos, diagnósticos y cobertura. |
| get_project_overview | Carpetas deducidas de rutas, Technology y Entry con sus ubicaciones. |
| get_dependencies | query devuelve file, edges y other. Cada evidencia expone línea y tipo. La columna se conserva internamente. |
| generate_diagram | El generador recibe los pares internos de la misma consulta. Una flecha corresponde a un par. |

La cobertura cuenta los archivos de código por estado y las declaraciones unresolved. Un diagnóstico repetido no incrementa ese contador. El adaptador agrega el contexto del escaneo, aplica límites y traduce errores. La resolución de nombres ambiguos ocurre antes de query, que recibe una ruta exacta.

## 5. Evolución a SQLite

Usar claves externas compuestas que incluyan scanId en los dos extremos de Dependency. Evidence apuntaría a la terna completa del par. Indexar también por scanId y target para la consulta inversa. Para conservar la exclusividad entre referencias se puede unificar la posición en una tabla de declaraciones y derivar los pares internos mediante una vista. Publicar cada versión en una transacción. Quedan pendientes la política de retención y la identidad entre sesiones.

## 6. Alcance de la verificación

Se ejecutó el índice con datos sintéticos en Node.js. Se verificaron ambas direcciones, la referencia pendiente, el archivo inexistente, dos declaraciones en una misma línea, la retirada de una relación al reconstruir el índice y el rechazo de un destino ausente. Al añadir el contexto del ejemplo, la respuesta coincidió con get_dependencies y su esquema JSON.

El prototipo presupone datos del lector y del analizador. No implementa todavía el escaneo, la validación de todas las entidades, el transporte MCP ni SQLite. Quedan pendientes la comprobación estática con TypeScript y la prueba visual del diagrama.
