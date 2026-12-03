##SOLUCIÓN 1 (ELEGIDA)

## Planos y Esquemas del Prototipo
### Vista interna 2
<img width="520" height="596" alt="image" src="https://github.com/user-attachments/assets/7e1fe1da-211b-40f0-b3ff-31b2365c51a2" />

### Vista Superior
<img width="600" height="675" alt="image" src="https://github.com/user-attachments/assets/22bf6e93-740f-4847-9606-e9cbfd3a2ce7" />

### Vista Frontal
<img width="563" height="671" alt="image" src="https://github.com/user-attachments/assets/e506d7df-66d0-4027-aa53-92e0e77a7949" />

### Vista Lateral
<img width="576" height="1024" alt="image" src="https://github.com/user-attachments/assets/738b37d3-9377-4d3f-86b5-080b57611c7a" />

### Detalle Interno 
<img width="377" height="262" alt="image" src="https://github.com/user-attachments/assets/ca546736-3953-44f6-825f-0bf267ec6dd8" />

## Descripción de funcionamiento

El sistema de monitoreo basado en **ESP32** se alimenta mediante una **batería de litio de 3.7 V**, cuya energía pasa por el **regulador de voltaje** para suministrar una tensión estable al microcontrolador y a los periféricos, controlando el encendido general mediante el **interruptor**. El cableado interno de energía y señales se organiza a través de las **borneras**.

En operación, el sistema obtiene las medidas de los parámetros mediante la **sonda de pH**, acondicionada por el **sensor de pH**, y el **sensor de humedad**. A partir de estas mediciones, el **ESP32** clasifica el tipo de suelo, identifica un tipo de cultivo apto y presenta los resultados en la **pantalla**, apoyándose en **1 LED** para indicar el estado del sistema.

## Tabla de piezas y ubicación por globo

| Globo | Pieza / Componente | Observación / Ubicación |
| :--- | :--- | :--- |
| **1** | Pantalla | Indicada con el globo **1** en las vistas del plano |
| **2** | 1 LED | Indicador superior derecho en la vista frontal (globo **2**) |
| **3** | Interruptor | Indicado con el globo **3** en la vista frontal |
| **4** | Tubo cilíndrico | Cuerpo inferior / sonda de medición (globo **4**) |
| **5** | contenedor de agua / lateral | Indicada con el globo **5** en la vista lateral |
| **6** | Carcasa / Compartimento | Indicado con el globo **6** en la vista lateral |
| **7–10** | Sensores (sensor de ph, sensor de temperatura, sensor de humedad, sensor de conductividad electrica) | Elementos de sonda/medición numerados **7**, **8**, **9** y **10** |
| **8** | Interruptor | Indicado con el globo **8** en el plano |
| **Interno** | Sensor de pH | Módulo electrónico interno de lectura de pH |
| **Interno** | Batería de litio de 3.7 V | Fuente de alimentación interna de 3.7 V |
| **Interno** | Regulador de voltaje | Regulador interno para alimentación del ESP32 |
| **Interno** | Borneras | Bloques de conexión interna para cables |


## Boceto de solución 1

![Boceto de solución 1](<<img width="866" height="616" alt="Screenshot 2026-12-02 215634" src="https://github.com/user-attachments/assets/2dc4a332-efaf-4234-882e-1b7fdaafbe95" />
>)

### Identificación de componentes

| N.° | Componente |
|:---:|---|
| 1 | Empuñadura |
| 2 | Vástago |
| 3 | Carcasa |
| 4 | Pantalla táctil |
| 5 | Placa principal |
| 6 | Módulo GPS |
| 7 | Batería |
| 8 | Puerto USB-C |
| 9 | Interruptor y LED |
| 10 | Marco en U |
| 11 | Cable interno |
| 12 | Sensor óptico |
| 13 | Anillos de electrodos |
| 14 | Punta cónica |

## Boceto de solución 2



<img width="1600" height="945" alt="WhatsApp Image 2026-12-02 at 21 06 08" src="https://github.com/user-attachments/assets/797f68e2-bfda-4108-aa4d-4b0e37f5b69f" />


### Identificación de componentes

| N.° | Componente |
|:---:|---|
| 1 | Carcasa negra, vertical (cuerpo + tapa) |
| 2 | Marco impreso en 3D del LCD |
| 3 | Pantalla LCD 16×2 (con adaptador I2C) |
| 4 | Pulsador rojo |
| 5 | Interruptor lateral (pared derecha) |
| 6 | ESP32 sobre placa de expansión |
| 7 | Batería 18650 con portapilas |
| 8 | GPS BN-220 |
| 9 | Módulo azul  |
| 10 | Módulos negros inferiores  |
| 11 | Sonda de temperatura DS18B20 |
| 12 | Sonda de pH (varilla metálica) |
| 13 | Sensor de humedad SEN-00160 (dos puntas) |
| 14 | Pasacables inferiores de las sondas |
| 15 | Cableado interno y cables flexibles (punteado) |
| 16 | Tornillos de la tapa (×4) |
