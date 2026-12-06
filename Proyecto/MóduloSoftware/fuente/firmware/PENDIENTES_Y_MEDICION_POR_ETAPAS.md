# Pendientes acordados y propuesta de medición por etapas

Actualizado: 2026-12-03, America/Lima.

## Guardado para retomar cuando el propietario tenga el ESP32

No implementar estas funciones hasta que el propietario retome el tema:

1. OTA autenticada: actualización inalámbrica de firmware, con comprobación de
   particiones/tamaño y procedimiento de recuperación mediante USB accesible.
2. Configuración de red sin USB: cambiar SSID y contraseña desde una interfaz
   local protegida y conservarlos en memoria no volátil. No publicar credenciales
   ni registrarlas en consola. Mantener un mecanismo de recuperación.
3. Cola persistente de muestras sin conexión: reintentos idempotentes, capacidad
   limitada y comportamiento explícito cuando se llena. El firmware actual solo
   conserva temporalmente una trama; no tiene historial offline completo.
4. Dirección estable del backend: evitar que un cambio de IP de la laptop deje
   al dispositivo sin destino; definir alojamiento/direccionamiento adecuado.

El encendido y envío por WiFi ya existen, pero las funciones anteriores todavía
no están implementadas. Conservar acceso físico al USB mientras sean pendientes.

## Nueva necesidad: una muestra con dos etapas de preparación

El propietario explicó el procedimiento físico:

- Antes de abrir el caño y añadir agua destilada: capturar humedad y temperatura
  del suelo traído. Llamar a esta etapa «Suelo antes de añadir agua»; no deducir
  que el suelo tiene humedad cero ni que fue secado en laboratorio.
- Después de añadir agua y formar la mezcla: capturar pH y CE de la fase acuosa.
- El análisis debe usar esos cuatro valores de una única muestra, conservando
  las dos primeras lecturas aunque después se moje la sonda capacitiva.

Estado actual: **implementado en las fuentes y compilado**. El backend y el
dashboard guardan sesiones persistentes; el firmware confirma capturas por WiFi
y el análisis usa la muestra consolidada. La migración está aplicada en FD7.
Firmware por etapas y LED GPIO2 cargado al ESP32 por COM6, con hash verificado.
Falta comprobar ambas etapas físicamente.
El procedimiento vigente está en `../database/MEDICION_POR_ETAPAS.md`.
La sección siguiente conserva el diseño original para referencia.

## Flujo recomendado

1. «Nueva muestra»: crear `sample_id`, vincular dispositivo, propietario y
   ubicación/textura de muestreo. Mantener separado el identificador de muestra
   de `boot_id/sequence`, que identifica tramas y reintentos de transporte.
2. Estado SUELO: recibir lecturas recientes y mostrar humedad y temperatura.
   Botón «Guardar suelo y continuar»: capturar una ventana de lecturas válidas,
   conservar sus tiempos, unidades, calidad y señales originales, y confirmar
   el guardado antes de pedir que se añada agua. Si no hay datos recientes o el
   dispositivo no está disponible, no capturar automáticamente datos antiguos.
3. Estado SOLUCION: mantener inmutables humedad/temperatura de suelo. El usuario
   abre el caño y prepara la mezcla. Recibir pH/CE hasta estabilización; no asumir
   que transcurrir unos segundos garantiza una lectura utilizable.
4. «Guardar solución y analizar»: capturar pH/CE de esa etapa y finalizar un
   registro consolidado. Si falta un valor, informar que está incompleto, sin
   rellenarlo con otro recipiente, otra sesión ni una trama antigua.
5. Estado FINALIZADA: analizar el registro consolidado, mostrarlo y conservarlo
   en historial. «Nueva muestra» inicia otra sesión sin modificar la anterior.

Ejemplo de contenido conceptual (no es aún un contrato API):

```
sample_id
device_id / user_id / location_snapshot
soil_stage: { moisture, soil_temperature_c, captured_at, quality, raw }
solution_stage: { ph, ec, solution_temperature_c, captured_at, quality, raw }
preparation: { soil_amount, distilled_water_amount, method }
status: soil | solution | finalized | cancelled
```

## Temperatura y compensación de CE

La temperatura de suelo capturada en la primera etapa no debe cambiar en el
resultado final. La DS18B20 puede seguir adquiriendo durante la segunda etapa,
si realmente está midiendo la misma solución que TDS. Su lectura de esa etapa
se almacena aparte como `solution_temperature_c` y se usa para compensar CE.
No utilizar la temperatura congelada de suelo para compensar una solución a
otra temperatura. No es necesario apagar físicamente los dos primeros sensores.

## Control y consistencia

- Preferir botones explícitos de captura a deducir automáticamente la entrada
  de agua. Humedad natural, contacto y fluctuaciones pueden activar umbrales falsos.
- No pausar toda la adquisición ni limitarse a congelar números en el navegador.
  Lo que se conserva es la instantánea de cada etapa, ligada a la misma muestra.
- Un primer flujo de captura puede residir en backend/dashboard con la telemetría
  actual: el servidor guarda la etapa suelo y después la etapa solución. Esto no
  añade por sí solo comandos remotos al ESP32 ni cambia su compensación térmica.
- Para un protocolo completo, implementar estados/comandos por WiFi, confirmación
  de recepción y sincronización del LCD. Cada comando debe llevar identificador
  para que repetir una petición no capture dos veces ni cambie de muestra.
- Los comandos se autorizan por cuenta/dispositivo; el dispositivo solo consulta
  sus órdenes. Manejar pérdida de red, reinicios, cancelación y recarga de página.
- El análisis activo debe usar muestras finalizadas, no la última trama libre.
- Registrar cantidades/procedimiento de suelo y agua para poder repetir la
  preparación y conocer el método de la lectura de CE/pH.
- La captura por etapas no modifica ni certifica calibración o exactitud.

El flujo descrito se incorporó a firmware, API e interfaz el 2026-12-03. Los
pendientes de OTA, configuración WiFi y cola offline de la primera sección
permanecen aplazados. La implementación no añade datos ficticios a las mediciones.
