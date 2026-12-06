// Plantilla Arduino ESP32. Instalar ArduinoJson 7 y seleccionar la placa ESP32.
// Implementar cada sensor según su modelo, calibración y circuito reales.
#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <math.h>
const char* WIFI_SSID = "TU_WIFI";
const char* WIFI_PASSWORD = "TU_CLAVE";
const char* SERVER_URL = "http://192.168.1.100:3000/api/readings";
const char* DEVICE_TOKEN = ""; // Mismo valor que DEVICE_TOKEN en el servidor, si lo configuras.
float readPH() { return NAN; } // TODO: sensor de pH calibrado.
float readMoisture() { return NAN; } // TODO: humedad del suelo, %.
float readTemperature() { return NAN; } // TODO: temperatura del suelo, °C.
float readEC() { return NAN; } // TODO: conductividad, mS/cm.
void setup() { Serial.begin(115200); WiFi.begin(WIFI_SSID, WIFI_PASSWORD); }
void loop() {
  if (WiFi.status() != WL_CONNECTED) { delay(3000); return; }
  float ph=readPH(), moisture=readMoisture(), temperature=readTemperature(), ec=readEC();
  if (!isfinite(ph)||!isfinite(moisture)||!isfinite(temperature)||!isfinite(ec)) {
    Serial.println("Pendiente: implementar y calibrar los cuatro sensores."); delay(5000); return;
  }
  JsonDocument doc; doc["ph"]=ph; doc["moisture"]=moisture; doc["temperature"]=temperature; doc["ec"]=ec;
  String body; serializeJson(doc,body);
  HTTPClient http; http.setTimeout(5000); http.begin(SERVER_URL); http.addHeader("Content-Type","application/json");
  if (strlen(DEVICE_TOKEN)>0) http.addHeader("Authorization",String("Bearer ")+DEVICE_TOKEN);
  int code=http.POST(body); Serial.printf("Respuesta del servidor: %d\n",code); http.end(); delay(5000);
}
