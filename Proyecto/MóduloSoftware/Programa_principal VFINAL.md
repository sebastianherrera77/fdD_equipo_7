# AllpaTech — Sistema de monitoreo y análisis preliminar de suelos

## Descripción

AllpaTech integra un dispositivo ESP32 con una plataforma web para registrar parámetros de una muestra de suelo y compararlos con criterios de cultivos. El dashboard permite revisar las mediciones, consultar la textura estimada en un mapa y explorar la compatibilidad preliminar con cultivos del catálogo.

El sistema es orientativo: las estimaciones del prototipo no sustituyen un análisis de laboratorio ni garantizan el rendimiento de un cultivo.

## Arquitectura

```mermaid
flowchart LR
    ESP32[ESP32 y sensores] -->|Wi-Fi / HTTPS local| API[Backend NestJS]
    API --> DB[(Supabase PostgreSQL)]
    WEB[Dashboard web] -->|API REST| API
    API --> MAP[OpenLandMap: textura estimada]
    API --> GEO[Photon / OpenStreetMap: búsqueda y mapa]
    DB --> ANALISIS[Comparación con criterios de cultivos]
    MAP --> ANALISIS
    ANALISIS --> WEB
```

- **Dispositivo:** ESP32 con sensor capacitivo de humedad, sonda DS18B20, sensor analógico de pH y módulo TDS.
- **Frontend:** dashboard web en JavaScript, con visualizaciones ECharts y mapa Leaflet.
- **Backend:** API REST desarrollada con NestJS y TypeScript. Valida las lecturas y coordina el acceso a Supabase.
- **Base de datos:** Supabase Auth y PostgreSQL con políticas de acceso por usuario.

## Secciones del dashboard

- **Vista general:** resumen de las últimas mediciones y su estado.
- **Sensores:** lecturas e historial por parámetro.
- **Mapa de suelos:** búsqueda o selección de una ubicación y consulta de textura estimada.
- **Análisis:** comparación de los datos disponibles con los rangos del catálogo de cultivos.
- **Historial:** consulta y exportación de registros.
- **Adquisición:** control de las capturas de una muestra en dos etapas.
- **Configuración:** preferencias de visualización y límites de alerta.

## Flujo de medición

1. El ESP32 lee continuamente los cuatro sensores.
2. En la primera captura se guardan la humedad y la temperatura de la muestra original, antes de añadir agua.
3. El usuario agrega agua destilada manualmente. El LED indica cuándo corresponde pasar a esta etapa; no detecta automáticamente el agua.
4. En la segunda captura se guardan el pH y la lectura TDS/CE de la solución acuosa.
5. El backend asocia ambas capturas a una sesión y conserva la lectura consolidada para el análisis.

La ubicación seleccionada en el mapa agrega una referencia textural estimada. No es una medición directa del ESP32.

## Datos y tablas principales

| Tabla | Función |
| --- | --- |
| `profiles` | Perfil del usuario y estado de aprobación |
| `devices` | Registro y estado de los dispositivos |
| `device_assignments` | Asociación del dispositivo con una cuenta |
| `device_telemetry` | Lecturas del ESP32, fecha, calidad y señales originales |
| `sampling_sessions` | Capturas de suelo y solución, estado y lectura consolidada |
| `crop_criteria` | Rangos de comparación de los cultivos |
| `parcels` | Estructura para información de parcelas |
| `audit_events` | Registro de eventos administrativos |

Las credenciales de dispositivos se guardan como hashes en el esquema privado de Supabase. Las tablas expuestas utilizan políticas RLS para limitar el acceso según el usuario y su estado.

## Comparación de cultivos y límites

El análisis compara los valores disponibles de pH, humedad, temperatura y CE/TDS con los criterios cargados, además de considerar la textura obtenida para la ubicación elegida.

Los valores que el firmware no tiene calibrados se marcan como estimados o pueden aparecer sin lectura. La CE calculada desde TDS no equivale automáticamente a una medición de CE de extracto de saturación del suelo. Por ello, el resultado representa compatibilidad preliminar según los datos disponibles.

## Mapa

El backend consulta el raster de textura USDA de OpenLandMap para la ubicación y profundidad seleccionadas. El buscador de lugares utiliza Photon y el mapa base utiliza OpenStreetMap. La clase textural es una estimación cartográfica y puede no representar cada punto exacto de una parcela.

## Ejecución local

Requisitos: Node.js 20.19 o superior, npm y las variables privadas de configuración.

Desde la carpeta del proyecto:

1. Ejecutar `npm ci`.
2. Copiar `.env.example` como `.env` y completar la configuración local.
3. Ejecutar `npm run build`.
4. Ejecutar `npm start`.
5. Abrir `http://localhost:3000`.

Para que el ESP32 se conecte, el backend debe estar accesible desde la misma red y el firmware debe usar la dirección IP local del equipo servidor.

## Seguridad

No subir a GitHub `.env`, `secrets.h`, contraseñas Wi-Fi, tokens del ESP32 ni claves administrativas de Supabase. El archivo `secrets.h` debe existir solo en la copia local del firmware. No incluir credenciales reales en este README.

## Endpoints principales

- `POST /api/device/telemetry`: recepción de telemetría del ESP32.
- `GET /api/telemetry/latest` y `GET /api/telemetry/history`: lecturas accesibles para la cuenta.
- `GET /api/sampling`, `POST /api/sampling/start` y `POST /api/sampling/:id/action`: consulta y control de sesiones.
- `POST /api/analysis`: comparación con el catálogo.
- `GET /api/geo/places`, `GET /api/geo/soil-context` y `GET /api/geo/soil-overlay`: búsqueda y consulta cartográfica.
- `/api/auth/*`: registro, sesión y cierre de sesión.
