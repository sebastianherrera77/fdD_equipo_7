#pragma once
#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <Preferences.h>
#include <Wire.h>
#include <hd44780.h>
#include <hd44780ioClass/hd44780_I2Cexp.h>
#include "secrets.h"
#include <math.h>
#include <Ticker.h>
#include <atomic>

// Pines comprobados en el montaje. El grifo sigue siendo manual.
constexpr int PH_PIN=32,TDS_PIN=35,MOISTURE_PIN=34,TEMP_PIN=4;
// EasyEDA: LED_READY -> R4 (220 ohm) -> anodo LED1; catodo a GND.
constexpr int LED_AGUA_PIN=2;
constexpr uint32_t SAMPLE_MS=2000,SEND_MS=5000,POLL_MS=3000;
constexpr uint8_t CAPTURE_READINGS=3;
OneWire wire(TEMP_PIN);
DallasTemperature thermometer(&wire);
Preferences calibration;
hd44780_I2Cexp lcd;

// Estimaciones manuales existentes: no son una calibracion con patrones.
constexpr float PH_REFERENCIA=7.30f,PH_MV_REFERENCIA=1773.0f;
constexpr float PH_POR_VOLTIO=-8.55f,PH_CORRECCION=0.0f;
constexpr float HUMEDAD_ADC_SECO=4095.0f,HUMEDAD_ADC_HUMEDO=0.0f;
float phMv=NAN,moistureMv=NAN,tdsMv=NAN,temperature=NAN;
float currentPH=NAN,currentMoisture=NAN,currentEC=NAN;
int phAdc=0,moistureAdc=0,tdsAdc=0;
bool phEstimated=false,moistureEstimated=false,ecEstimated=false;
bool manualSolutionTemperature=false,lcdReady=false;
String bootId,serialLine,latestSnapshot,pendingPayload;
uint32_t sequenceNumber=0,lastSample=0,lastSend=0,lastReconnect=0,pendingAt=0;

String samplingSession,samplingStage="idle",captureCommand,captureAction;
String pendingAck,pendingAckSnapshot;
bool ackSnapshotSent=false;
uint8_t captureCount=0,lcdPage=0;
uint32_t lastPoll=0,lastAckAttempt=0,lastLcdChange=0,captureStarted=0;
float previousCaptureA=NAN,previousCaptureB=NAN;
float frozenTemperature=NAN,frozenMoisture=NAN,finalPH=NAN,finalEC=NAN;
bool frozenMoistureEstimated=false,finalPHEstimated=false,finalECEstimated=false;
bool hasFrozenSoil=false,hasFrozenSolution=false;
String captureMessage;
Ticker ledAguaTimer;
std::atomic<bool> ledAguaParpadeando{false};

// Timer independiente: el parpadeo continua durante conversiones y peticiones WiFi.
void pulsoLedAgua(){
 static bool encendido=false;
 encendido=ledAguaParpadeando.load(std::memory_order_relaxed)?!encendido:false;
 digitalWrite(LED_AGUA_PIN,encendido?HIGH:LOW);
}
void actualizarLedAgua(){
 const bool esperandoAgua=hasFrozenSoil&&samplingStage=="solution";
 ledAguaParpadeando.store(esperandoAgua,std::memory_order_relaxed);
 if(!esperandoAgua)digitalWrite(LED_AGUA_PIN,LOW);
}

String number(float value,int decimals=3){return isfinite(value)?String(value,decimals):String("null");}
float jsonFloat(JsonVariantConst value){
 if(value.isNull()||value.is<bool>()||(!value.is<float>()&&!value.is<long>()))return NAN;
 const float result=value.as<float>();return isfinite(result)?result:NAN;
}
bool solutionMode(){
 if(samplingSession.length())return samplingStage=="solution"||samplingStage=="capture_solution"||samplingStage=="finalized";
 return manualSolutionTemperature;
}
void lcdLine(uint8_t row,const char* text){
 lcd.setCursor(0,row);uint8_t i=0;
 for(;i<16&&text[i];i++)lcd.write(text[i]);for(;i<16;i++)lcd.write(' ');
}
void updateLCD(){
 if(!lcdReady)return;
 char line[40];
 if(lcdPage==0){
  const float t=hasFrozenSoil?frozenTemperature:temperature;
  const float h=hasFrozenSoil?frozenMoisture:currentMoisture;
  const bool estimated=hasFrozenSoil?frozenMoistureEstimated:moistureEstimated;
  if(isfinite(t))snprintf(line,sizeof(line),hasFrozenSoil?"T suelo: %.1f C":"Temp: %.1f C",t);else snprintf(line,sizeof(line),"Temp: sin dato");
  lcdLine(0,line);
  if(isfinite(h))snprintf(line,sizeof(line),estimated?"Hum: %.1f %%rel":"Hum: %.1f %%CC",h);else snprintf(line,sizeof(line),"Hum: sin lectura");
  lcdLine(1,line);
 }else if(lcdPage==1){
  const float ph=hasFrozenSolution?finalPH:currentPH,ec=hasFrozenSolution?finalEC:currentEC;
  const bool pe=hasFrozenSolution?finalPHEstimated:phEstimated,ee=hasFrozenSolution?finalECEstimated:ecEstimated;
  if(isfinite(ph))snprintf(line,sizeof(line),pe?"pH~ %.2f":"pH: %.2f",ph);else snprintf(line,sizeof(line),"pH: sin lectura");lcdLine(0,line);
  if(isfinite(ec))snprintf(line,sizeof(line),ee?"CE~%.3f dS/m":"CE:%.3f dS/m",ec);else snprintf(line,sizeof(line),"CE: sin lectura");lcdLine(1,line);
 }else{
  const char* title=samplingStage=="soil"?"ETAPA: SUELO":samplingStage=="capture_soil"?"GUARDANDO SUELO":samplingStage=="solution"?"ETAPA: SOLUCION":samplingStage=="capture_solution"?"GUARDANDO LIQUIDO":samplingStage=="finalized"?"MUESTRA GUARDADA":"ALLPATECH / VIVO";
  lcdLine(0,title);
  if(WiFi.status()!=WL_CONNECTED)lcdLine(1,"WiFi sin enlace");
  else if(captureMessage.length())lcdLine(1,captureMessage.c_str());
  else if(samplingStage=="solution")lcdLine(1,"AGREGAR AGUA");
  else if(samplingStage=="soil")lcdLine(1,"Guardar en web");
  else lcdLine(1,"WiFi conectado");
 }
}
float linear(float mv,const char* prefix){
 const String a=String(prefix)+"1v",b=String(prefix)+"2v",c=String(prefix)+"1x",d=String(prefix)+"2x";
 const float v1=calibration.getFloat(a.c_str(),NAN),v2=calibration.getFloat(b.c_str(),NAN);
 const float x1=calibration.getFloat(c.c_str(),NAN),x2=calibration.getFloat(d.c_str(),NAN);
 if(!isfinite(v1)||!isfinite(v2)||!isfinite(x1)||!isfinite(x2)||fabs(v2-v1)<20||x1==x2)return NAN;
 return x1+(mv-v1)*(x2-x1)/(v2-v1);
}
void analogChannel(int pin,int &adc,float &mv){
 uint32_t sum=0,millivolts=0;analogRead(pin);delayMicroseconds(200);
 for(int i=0;i<32;i++){sum+=analogRead(pin);millivolts+=analogReadMilliVolts(pin);delay(2);}
 adc=sum/32;mv=millivolts/32.0f;
}
float tdsBase(){
 if(!solutionMode()||!isfinite(temperature)||temperature<0||temperature>50||tdsAdc<5||tdsAdc>4090||tdsMv>2300)return NAN;
 const float v=tdsMv/1000.0f;
 return (133.42f*v*v*v-255.86f*v*v+857.39f*v)*0.5f/(1+0.02f*(temperature-25));
}
void readSensors(){
 // Los cuatro sensores se leen siempre. La etapa solo decide que valores guardar.
 thermometer.requestTemperatures();const float t=thermometer.getTempCByIndex(0);
 temperature=(isfinite(t)&&t!=DEVICE_DISCONNECTED_C&&t>=-40&&t<=125)?t:NAN;
 analogChannel(PH_PIN,phAdc,phMv);analogChannel(TDS_PIN,tdsAdc,tdsMv);analogChannel(MOISTURE_PIN,moistureAdc,moistureMv);
}
void calibrationCommand(String command){
 command.trim();
 if(command=="TEMP soil"||command=="TEMP solution"){
  if(samplingSession.length()){Serial.println("La etapa de la muestra controla el medio de temperatura.");return;}
  manualSolutionTemperature=command.endsWith("solution");Serial.println(manualSolutionTemperature?"Sonda en solucion":"Sonda en suelo");return;
 }
 const int split=command.indexOf(' ');if(split<0){Serial.println("Comandos: PH1 7 | PH2 4 | HUM1 <CC conocida> | HUM2 <CC conocida> | TDS <ppm patron> | TEMP soil | TEMP solution");return;}
 const String key=command.substring(0,split),argument=command.substring(split+1);
 char* tail=nullptr;const float value=strtof(argument.c_str(),&tail);
 if(tail==argument.c_str()||*tail!='\0'||!isfinite(value)){Serial.println("Valor invalido");return;}
 if(key=="PH1"||key=="PH2"||key=="HUM1"||key=="HUM2"){
  const bool ph=key.startsWith("PH");const float mv=ph?phMv:moistureMv;const int adc=ph?phAdc:moistureAdc;
  if(!isfinite(mv)||adc<5||adc>4090||value<0||value>(ph?14:100)){Serial.println("Senal o referencia fuera de rango");return;}
  const String prefix=String(ph?"p":"h")+(key.endsWith("1")?"1":"2");
  calibration.putFloat((prefix+"v").c_str(),mv);calibration.putFloat((prefix+"x").c_str(),value);
  Serial.println("Punto guardado. Se requieren dos referencias fisicas distintas.");return;
 }
 if(key=="TDS"){
  const float base=tdsBase();if(!isfinite(base)||base<=0||value<=0||value>1000){Serial.println("TDS requiere patron y sonda termica en la misma solucion");return;}
  const float k=value/base;if(k<0.25f||k>4){Serial.println("Revisar patron, cableado y temperatura");return;}
  calibration.putFloat("tdsk",k);Serial.println("Factor TDS guardado");return;
 }
 Serial.println("Comando no reconocido");
}
String makeSnapshot(){
 float ph=linear(phMv,"p"),moisture=linear(moistureMv,"h"),tds=tdsBase()*calibration.getFloat("tdsk",NAN);
 if(phAdc<5||phAdc>4090||ph<0||ph>14)ph=NAN;
 if(moistureAdc<5||moistureAdc>4090||moisture<0||moisture>100)moisture=NAN;
 if(tds<0||tds>1000)tds=NAN;
 const bool phCal=isfinite(ph),humCal=isfinite(moisture),ecCal=isfinite(tds);
 phEstimated=false;moistureEstimated=false;ecEstimated=false;
 if(!phCal&&phAdc>15&&phAdc<4080){const float v=PH_REFERENCIA+(phMv-PH_MV_REFERENCIA)/1000.0f*PH_POR_VOLTIO+PH_CORRECCION;if(v>=0&&v<=14){ph=v;phEstimated=true;}}
 if(!humCal&&fabs(HUMEDAD_ADC_SECO-HUMEDAD_ADC_HUMEDO)>1){const float v=100*(HUMEDAD_ADC_SECO-moistureAdc)/(HUMEDAD_ADC_SECO-HUMEDAD_ADC_HUMEDO);if(v>=0&&v<=100){moisture=v;moistureEstimated=true;}}
 if(!ecCal&&tdsAdc>15&&tdsAdc<4080&&tdsMv<=2300){
  const float temp=solutionMode()?temperature:25.0f;
  if(isfinite(temp)&&temp>=0&&temp<=50){const float v=tdsMv/1000.0f;const float estimate=(133.42f*v*v*v-255.86f*v*v+857.39f*v)*0.5f/(1+0.02f*(temp-25));if(estimate>=0&&estimate<=1000){tds=estimate;ecEstimated=true;}}
 }
 currentPH=ph;currentMoisture=moisture;currentEC=tds/500.0f;
 String out="{\"boot_id\":\""+bootId+"\",\"sequence\":"+String(sequenceNumber++)+",\"ph\":"+number(ph)+",\"moisture\":"+number(moisture)+",\"temperature\":"+number(temperature)+",\"ec\":"+number(currentEC);
 out+=",\"quality\":{\"ph\":{\"calibrated\":"+String(phCal?"true":"false")+",\"estimated\":"+String(phEstimated?"true":"false")+",\"method\":\""+String(phEstimated?"manual_unverified":"aqueous_two_point")+"\",\"medium\":\"soil_extract\"}";
 out+=",\"moisture\":{\"calibrated\":"+String(humCal?"true":"false")+",\"estimated\":"+String(moistureEstimated?"true":"false")+",\"method\":\""+String(moistureEstimated?"relative_adc":"percent_field_capacity")+"\",\"medium\":\"soil\"}";
 out+=",\"temperature\":{\"calibrated\":"+String(isfinite(temperature)?"true":"false")+",\"method\":\"DS18B20\",\"medium\":\""+String(solutionMode()?"solution":"soil")+"\"}";
 out+=",\"ec\":{\"calibrated\":"+String(ecCal?"true":"false")+",\"estimated\":"+String(ecEstimated?"true":"false")+",\"method\":\"solution_tds_estimate\",\"medium\":\"aqueous_solution\",\"temperature_basis\":\""+String(solutionMode()?"measured_solution":"assumed_25C")+"\"}}";
 out+=",\"raw\":{\"ph\":{\"gpio\":32,\"adc\":"+String(phAdc)+",\"mv\":"+number(phMv)+"},\"tds\":{\"gpio\":35,\"adc\":"+String(tdsAdc)+",\"mv\":"+number(tdsMv)+",\"ppm\":"+number(tds)+"},\"moisture\":{\"gpio\":34,\"adc\":"+String(moistureAdc)+",\"mv\":"+number(moistureMv)+"},\"captured_uptime_ms\":"+String(millis())+",\"sampling_stage\":\""+samplingStage+"\"}}";
 return out;
}
String apiRoot(){
 String root=SERVER_URL;const String suffix="/api/device/telemetry";
 if(root.endsWith(suffix))root.remove(root.length()-suffix.length());return root;
}
int deviceRequest(const String& url,const String* body,String& response){
 if(WiFi.status()!=WL_CONNECTED||strlen(DEVICE_TOKEN)!=64)return -1;
 HTTPClient client;client.setConnectTimeout(1500);client.setTimeout(2500);
 if(!client.begin(url))return -2;
 client.addHeader("Authorization","Bearer "+String(DEVICE_TOKEN));
 int status;if(body){client.addHeader("Content-Type","application/json");status=client.POST(*body);}else status=client.GET();
 if(status>0&&client.getSize()<=18000)response=client.getString();
 client.end();return status;
}
void clearCapture(){captureCommand="";captureAction="";pendingAck="";pendingAckSnapshot="";ackSnapshotSent=false;captureCount=0;captureMessage="";previousCaptureA=NAN;previousCaptureB=NAN;}
void restoreSoil(JsonObjectConst soil){
 if(soil.isNull())return;
 const float t=jsonFloat(soil["temperature"]),h=jsonFloat(soil["moisture"]);
 if(isfinite(t)&&isfinite(h)){frozenTemperature=t;frozenMoisture=h;frozenMoistureEstimated=soil["quality"]["moisture"]["estimated"]|false;hasFrozenSoil=true;}
}
void restoreSolution(JsonObjectConst solution){
 if(solution.isNull())return;
 const float ph=jsonFloat(solution["ph"]),ec=jsonFloat(solution["ec"]);
 if(isfinite(ph)&&isfinite(ec)){finalPH=ph;finalEC=ec;finalPHEstimated=solution["quality"]["ph"]["estimated"]|false;finalECEstimated=solution["quality"]["ec"]["estimated"]|false;hasFrozenSolution=true;}
}
void pollSampling(){
 if(WiFi.status()!=WL_CONNECTED)return;
 String response;const int status=deviceRequest(apiRoot()+"/api/device/sampling",nullptr,response);if(status!=200)return;
 DynamicJsonDocument doc(16384);if(deserializeJson(doc,response))return;
 const String id=doc["session_id"]|"",stage=doc["stage"]|"idle";
 if(id!=samplingSession){
  samplingSession=id;hasFrozenSoil=false;hasFrozenSolution=false;frozenTemperature=NAN;frozenMoisture=NAN;finalPH=NAN;finalEC=NAN;
  clearCapture();pendingPayload="";manualSolutionTemperature=false;
 }
 const bool known=stage=="soil"||stage=="capture_soil"||stage=="solution"||stage=="capture_solution"||stage=="finalized"||stage=="cancelled"||stage=="idle";
 if(!known)return;
 if(stage!=samplingStage){samplingStage=stage;pendingPayload="";Serial.println("Etapa de muestra: "+stage);}
 restoreSoil(doc["soil_snapshot"].as<JsonObjectConst>());restoreSolution(doc["solution_snapshot"].as<JsonObjectConst>());
 if(!id.length()||stage=="cancelled"||stage=="idle"){
  hasFrozenSoil=false;hasFrozenSolution=false;clearCapture();
 }else{
  const String cmd=doc["command_id"]|"",action=doc["action"]|"";
  if(!cmd.length()||(action!="capture_soil"&&action!="capture_solution"))clearCapture();
  else if(cmd!=captureCommand){
   clearCapture();captureCommand=cmd;captureAction=action;captureStarted=millis();captureMessage="Tomando lecturas";
   Serial.println(action=="capture_soil"?"Capturando suelo antes del agua":"Capturando solucion; DS18B20 junto a TDS");
  }
 }
 actualizarLedAgua();updateLCD();
}
void captureFreshReading(){
 if(!captureCommand.length()||pendingAck.length())return;
 if(static_cast<uint32_t>(millis()-captureStarted)>115000){captureMessage="Comando vencido";captureCount=0;return;}
 const bool soil=captureAction=="capture_soil";
 const float a=soil?temperature:currentPH,b=soil?currentMoisture:currentEC;
 const bool valid=isfinite(a)&&isfinite(b)&&(soil||(isfinite(temperature)&&temperature>=0&&temperature<=50));
 if(!valid){captureCount=0;captureMessage=soil?"Falta temp/hum":"Falta pH/CE/temp";return;}
 // Tres lecturas consecutivas con variacion acotada; no certifica precision.
 const float toleranceA=soil?0.5f:0.15f,toleranceB=soil?5.0f:fmaxf(0.03f,fabs(b)*0.05f);
 if(captureCount&&((fabs(a-previousCaptureA)>toleranceA)||(fabs(b-previousCaptureB)>toleranceB)))captureCount=0;
 previousCaptureA=a;previousCaptureB=b;captureCount++;
 captureMessage="Lecturas "+String(captureCount)+"/3";
 if(captureCount<CAPTURE_READINGS)return;
 pendingAckSnapshot=latestSnapshot;ackSnapshotSent=false;
 pendingAck="{\"session_id\":\""+samplingSession+"\",\"command_id\":\""+captureCommand+"\",\"action\":\""+captureAction+"\",\"snapshot\":"+pendingAckSnapshot;
 if(!soil)pendingAck+=",\"solution_temperature_c\":"+number(temperature);
 pendingAck+="}";captureMessage="Confirmando web";
}
void sendCaptureAck(){
 if(!pendingAck.length()||WiFi.status()!=WL_CONNECTED)return;
 String response;
 // Publicar exactamente la instantanea que se confirmara, nunca otra mas nueva.
 if(!ackSnapshotSent){
  const int status=deviceRequest(SERVER_URL,&pendingAckSnapshot,response);
  if(status<200||status>=300){Serial.printf("Sin confirmar captura: telemetria HTTP %d\n",status);return;}
  ackSnapshotSent=true;
 }
 response="";const int status=deviceRequest(apiRoot()+"/api/device/sampling/ack",&pendingAck,response);
 if(status>=200&&status<300){
  DynamicJsonDocument ack(1024);if(deserializeJson(ack,response)||!(ack["ok"]|false))return;
  DynamicJsonDocument captured(6144);
  if(!deserializeJson(captured,pendingAckSnapshot)){
   if(captureAction=="capture_soil")restoreSoil(captured.as<JsonObjectConst>());else restoreSolution(captured.as<JsonObjectConst>());
  }
  const String stage=ack["stage"]|"";if(stage=="solution"||stage=="finalized")samplingStage=stage;
  Serial.println(captureAction=="capture_soil"?"Suelo guardado. Puede preparar la solucion.":"Solucion guardada. Muestra finalizada.");
  clearCapture();pendingPayload="";lastPoll=millis()-POLL_MS;actualizarLedAgua();updateLCD();
 }else if(status==400||status==401||status==403||status==404||status==409||status==410||status==422){
  Serial.printf("Captura no aceptada: HTTP %d. Consultando estado.\n",status);clearCapture();pendingPayload="";lastPoll=millis()-POLL_MS;
 }else Serial.printf("Reintentando confirmacion de captura: HTTP %d\n",status);
}
void setup(){
 Serial.begin(115200);calibration.begin("allpatech",false);
 digitalWrite(LED_AGUA_PIN,LOW);pinMode(LED_AGUA_PIN,OUTPUT);
 ledAguaTimer.attach_ms(500,pulsoLedAgua);
 char id[17];snprintf(id,sizeof(id),"%08lx%08lx",(unsigned long)esp_random(),(unsigned long)esp_random());bootId=id;
 analogReadResolution(12);analogSetPinAttenuation(PH_PIN,ADC_11db);analogSetPinAttenuation(TDS_PIN,ADC_11db);analogSetPinAttenuation(MOISTURE_PIN,ADC_11db);
 thermometer.begin();thermometer.setResolution(12);
 Wire.begin(21,22);Wire.setClock(100000);Wire.setTimeOut(50);
 lcdReady=lcd.begin(16,2)==0;if(lcdReady){lcd.backlight();lcdLine(0,"ALLPATECH");lcdLine(1,"Conectando WiFi");}
 WiFi.mode(WIFI_STA);WiFi.setAutoReconnect(true);if(strlen(WIFI_SSID))WiFi.begin(WIFI_SSID,WIFI_PASSWORD);
 Serial.println("AllpaTech | PH32 TDS35 HUM34 TEMP4 | Serial 115200");
 Serial.println("Muestras por etapas: controlar desde Adquisicion del dashboard.");
 Serial.println("LED GPIO2 parpadea: suelo guardado, ya puede agregar agua destilada.");
 Serial.println("Estimaciones manuales existentes conservadas; no certifican calibracion.");
 lastSample=millis()-SAMPLE_MS;lastPoll=millis()-POLL_MS;
}
void loop(){
 actualizarLedAgua();
 while(Serial.available()){const char c=Serial.read();if(c=='\n'){calibrationCommand(serialLine);serialLine="";}else if(c!='\r'&&serialLine.length()<100)serialLine+=c;}
 uint32_t now=millis();
 if(now-lastLcdChange>=3000){lastLcdChange=now;lcdPage=(lcdPage+1)%3;updateLCD();}
 if(now-lastSample>=SAMPLE_MS){
  lastSample=now;readSensors();latestSnapshot=makeSnapshot();captureFreshReading();
  if(!pendingAck.length()&&(pendingPayload.length()==0||now-pendingAt>15000)){pendingPayload=latestSnapshot;pendingAt=now;}
  updateLCD();
 }
 now=millis();
 if(WiFi.status()!=WL_CONNECTED&&now-lastReconnect>=15000){lastReconnect=now;if(strlen(WIFI_SSID))WiFi.reconnect();}
 if(now-lastPoll>=POLL_MS){lastPoll=now;pollSampling();}
 now=millis();
 if(pendingAck.length()){
  if(now-lastAckAttempt>=3000){lastAckAttempt=now;sendCaptureAck();}
 }else if(pendingPayload.length()&&now-lastSend>=SEND_MS){
  lastSend=now;String response;const int status=deviceRequest(SERVER_URL,&pendingPayload,response);
  Serial.printf("Envio HTTP: %d\n",status);if(status>=200&&status<300)pendingPayload="";
 }
 delay(5);
}
