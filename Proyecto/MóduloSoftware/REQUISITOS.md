# Requisitos de instalación — AllpaTech

## 1. Plataforma web y backend

- Windows, macOS o Linux con terminal.
- **Node.js 20.19 o superior** y npm.
- Git para clonar/versionar el código.
- Proyecto Supabase activo con Auth, tablas, funciones/RPC, políticas RLS y migraciones del directorio `fuente/database/` y `fuente/supabase/migrations/` aplicadas según el estado del proyecto.
- Acceso a las variables de configuración del servidor. Mantenerlas solo en el `.env` local o en un gestor seguro del servidor:
  - `SUPABASE_URL`
  - `SUPABASE_PUBLISHABLE_KEY`
  - `APP_URL`
  - `HOST` y `PORT`
  - `DEVICE_TOKEN` solo si se usa la ruta antigua de compatibilidad
  - `PRESENTATION_KEY`, `PRESENTATION_OWNER_ID`, `PRESENTATION_DEVICE_ID` y `PRESENTATION_EXPIRES_AT` solo si se habilita el enlace temporal de visualización
- No se necesita instalar PostgreSQL local para ejecutar la aplicación conectada al Supabase alojado.

### Pasos

1. Instalar Node.js 20.19+.
2. Abrir PowerShell en `MóduloSoftware/fuente`.
3. Ejecutar `npm ci` para instalar las dependencias exactas de `package-lock.json`.
4. Copiar `.env.example` a `.env` y completar los valores privados en la computadora/servidor. No copiar el archivo real al repositorio.
5. Ejecutar `npm run build` y luego `npm start`.
6. Abrir `http://localhost:3000` en el navegador.

Comprobaciones disponibles: `npm run typecheck` revisa tipos de TypeScript; `npm test` ejecuta la batería de pruebas. Las pruebas que consultan servicios externos requieren sus variables y conectividad según el propio script.

## 2. ESP32 / Arduino IDE

- **Arduino IDE 2.x** (o Arduino IDE 1.8.19).
- Paquete de placas **esp32 by Espressif Systems**. El firmware se compiló con ESP32 core 2.0.17.
- Placa: **ESP32 Dev Module**.
- Puerto serial correcto del ESP32.
- En Arduino IDE, instalar estas bibliotecas desde el Gestor de bibliotecas:
  - **ArduinoJson 6.21.5**
  - **OneWire** (Paul Stoffregen)
  - **DallasTemperature** (Miles Burton)
  - **hd44780** (Bill Perry)
- `WiFi`, `HTTPClient`, `Preferences`, `Wire`, `Ticker` y `Arduino.h` vienen con el core ESP32; no instalarlas por separado.
- Monitor Serie: **115200 baudios**.

### Preparar el sketch

1. Abrir `fuente/firmware/allpatech/allpatech.ino`. Mantener `sampling_firmware.h` en la misma carpeta; el `.ino` lo incluye.
2. Crear una copia local de `secrets.example.h` con el nombre `secrets.h`.
3. Completar en ese archivo privado el SSID/contraseña Wi-Fi, la dirección local del backend y la credencial individual del dispositivo. No poner esos valores en el código público ni subir `secrets.h`.
4. Confirmar que el backend está activo y accesible desde la misma red Wi-Fi de 2.4 GHz. En el firmware usar la IP local de la computadora y el endpoint `/api/device/telemetry`; `localhost` no identifica a la computadora desde el ESP32.
5. Compilar y cargar el sketch. La lectura de temperatura/humedad del suelo se captura primero; tras confirmar esa etapa, el LED externo de GPIO2 parpadea para indicar que se puede añadir agua. Luego se capturan pH y TDS/CE de la solución y se finaliza la muestra desde el dashboard.

## 3. Hardware asociado

- ESP32 Dev Module.
- Sensor capacitivo de humedad del suelo en GPIO34.
- Módulo analógico de pH en GPIO32.
- Módulo TDS Gravity en GPIO35.
- Sonda DS18B20 en GPIO4.
- LCD I2C 16x2, SDA GPIO21 y SCL GPIO22.
- LED de aviso externo en GPIO2, según el esquema eléctrico.

Verificar alimentación y niveles de tensión en el montaje físico antes de conectar sensores analógicos al ESP32. La biblioteca no corrige riesgos eléctricos ni sustituye la calibración con referencias apropiadas.

## 4. Límite de interpretación

El firmware conserva señal cruda y metadatos de calidad. Los valores estimados de pH, humedad relativa y CE/TDS no equivalen automáticamente a mediciones de laboratorio ni a pH de extracto, % de capacidad de campo o CE de extracto saturado. El análisis web es una comparación exploratoria con los rangos cargados en el catálogo.

