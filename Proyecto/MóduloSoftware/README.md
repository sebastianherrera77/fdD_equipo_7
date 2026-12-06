# Módulo de software — AllpaTech

Este módulo reúne el código fuente de la plataforma web, el backend, las reglas compartidas de validación/análisis, los esquemas SQL y el firmware del ESP32.

## Código fuente

La carpeta [`fuente/`](fuente/) contiene una copia limpia del proyecto que se ejecuta. Se conservaron el código, las migraciones SQL, los datos de catálogo y los archivos de dependencias. Se excluyeron archivos generados, credenciales, `.env`, `secrets.h`, dependencias descargadas y registros locales.

El sketch principal del dispositivo está en [`fuente/firmware/allpatech/allpatech.ino`](fuente/firmware/allpatech/allpatech.ino). Debe permanecer junto con [`sampling_firmware.h`](fuente/firmware/allpatech/sampling_firmware.h). Arduino IDE también requiere un archivo local `secrets.h`, que se crea a partir de `secrets.example.h` y **no se sube a GitHub**.

## Arquitectura y funcionamiento

1. **ESP32:** lee pH (GPIO 32), TDS (GPIO 35), humedad capacitiva (GPIO 34) y temperatura DS18B20 (GPIO 4). Envía la telemetría por Wi-Fi al endpoint `POST /api/device/telemetry`. El firmware lleva identificador de arranque y secuencia para reconocer reintentos. El proceso experimental guarda primero temperatura/humedad del suelo y luego pH/TDS-CE de la solución; el backend conserva ambos snapshots en la misma muestra.
2. **Backend:** API REST construida con NestJS y TypeScript. Valida el formato de datos y la credencial del dispositivo; obtiene identidad, propietario y asignación desde la base de datos, no desde campos de identidad enviados por el ESP32. Expone autenticación, lecturas, análisis, catálogo, mapa y control de capturas.
3. **Supabase:** Supabase Auth gestiona cuentas por correo. El perfil nuevo queda pendiente; el acceso al contenido privado requiere correo confirmado y aprobación. PostgreSQL guarda perfiles, parcelas, equipos/asignaciones, telemetría, criterios de cultivos y sesiones de medición. RLS limita la lectura por propietario y las escrituras sensibles se realizan mediante funciones controladas. El cliente web no contiene claves administrativas.
4. **Frontend:** JavaScript modular, ECharts y Leaflet. Consulta la API del backend y presenta vista general, sensores, mapa, análisis, historial, adquisición y configuración. El análisis compara numéricamente los datos con los criterios cargados; una coincidencia es una estimación del prototipo, no una garantía agronómica ni evidencia de calibración.
5. **Mapa:** el backend consulta el raster de textura USDA de OpenLandMap para la coordenada/profundidad escogida y convierte el código en una clase textural. El buscador usa Photon/OpenStreetMap. La textura es información cartográfica estimada, no una lectura de los sensores.

## Backend: decisiones principales

- **NestJS + TypeScript:** separa controladores HTTP, servicios, configuración y acceso a datos por módulos (`backend/src`).
- **Supabase Auth + cookie HttpOnly:** las credenciales de sesión no se guardan en `localStorage`; el backend verifica cuenta, estado y aprobación antes de entregar información privada.
- **PostgreSQL y RLS:** las políticas de base de datos refuerzan el aislamiento por usuario. Los scripts SQL de referencia y migraciones están en `fuente/database/` y `fuente/supabase/migrations/`.
- **Credencial individual del dispositivo:** el ESP32 envía un token de dispositivo en el encabezado `Authorization`. La base valida su hash, estado, asignación y cuenta vinculada; no se usa una clave `service_role` en el navegador ni en el firmware.
- **Captura en dos etapas:** la sesión guarda una lectura del suelo antes de añadir agua y otra de la solución. El backend valida la etapa y la identidad de cada captura, evita duplicados y genera una lectura consolidada para el análisis.
- **Validación compartida:** `fuente/shared/` centraliza reglas de telemetría, geografía y comparación para que la API y la interfaz usen los mismos formatos.

## Instalar y ejecutar

Consulta [`REQUISITOS.md`](REQUISITOS.md) para instalar Node.js, configurar variables privadas, preparar Supabase y compilar/cargar el firmware.

```powershell
cd fuente
npm ci
Copy-Item .env.example .env
# Completar .env localmente con valores privados; no subirlo a GitHub.
npm run build
npm start
```

Luego se abre `http://localhost:3000`. Para que el ESP32 llegue al servidor, el backend debe escuchar en la red local (`HOST=0.0.0.0`) y `SERVER_URL` del firmware debe usar la IP LAN de la computadora, nunca `localhost`.

## Seguridad antes de publicar

- No subir `.env`, `firmware/allpatech/secrets.h`, tokens del ESP32, contraseñas Wi-Fi, contraseñas de cuentas, ni claves `service_role`/secret de Supabase.
- `fuente/.gitignore` excluye `.env` y `firmware/allpatech/secrets.h`. Mantener esas exclusiones al copiar o editar el proyecto.
- El firmware necesita una credencial individual en el dispositivo. Si una credencial llegara a publicarse, revocarla y emitir otra antes de seguir usando el equipo.
- La clave publicable de Supabase no reemplaza RLS ni es una clave administrativa. El backend no debe aceptar permisos basados en datos de perfil editables por el usuario.

## Carpetas importantes

| Ruta | Contenido |
| --- | --- |
| `fuente/frontend/src/` | Interfaz web y módulos de visualización |
| `fuente/backend/src/` | API NestJS, autenticación, telemetría y servicios |
| `fuente/shared/` | Validaciones y lógica compartida |
| `fuente/database/` | SQL del modelo de mediciones y capturas |
| `fuente/supabase/migrations/` | Migraciones versionadas de Supabase |
| `fuente/firmware/allpatech/` | Sketch ESP32, lógica por etapas y plantilla privada |
| `fuente/data/crop-criteria.json` | Catálogo operativo de comparación de cultivos |

