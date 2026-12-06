import {BadRequestException,ForbiddenException,Inject,Injectable,NotFoundException,ServiceUnavailableException} from '@nestjs/common';
import {createHash,timingSafeEqual} from 'node:crypto';
import {APP_CONFIG,type AppConfiguration} from '../config/configuration.js';
import {validTelemetry} from '../../../shared/telemetry.js';
import {assessNumericCatalog} from '../../../shared/analysis.js';
import {validSoilContext} from '../../../shared/geo.js';
import {validRange} from '../../../shared/model.js';
import {limits} from '../../../shared/domain.js';
import {SUPABASE_HTTP} from '../supabase/supabase.service.js';

const channels=['ph','moisture','temperature','ec'] as const;
const methods=new Set(['manual_unverified','aqueous_two_point','relative_adc','percent_field_capacity','DS18B20','solution_tds_estimate']);
const media=new Set(['soil','soil_extract','solution','aqueous_solution']);
const object=(value:unknown):value is Record<string,unknown>=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value);
type Quality={calibrated?:boolean;estimated?:boolean;method?:string;medium?:string};
type Reading={ph:number|null;moisture:number|null;temperature:number|null;ec:number|null;timestamp:string;quality:Record<string,Quality>};

@Injectable()
export class PresentationService {
 private readonly readings=new Map<string,Reading>();
 private dashboardCache:{value:Record<string,unknown>;time:number}|null=null;
 private dashboardFlight:Promise<Record<string,unknown>>|null=null;
 private dashboardEpoch=0;
 constructor(@Inject(APP_CONFIG) private readonly config:AppConfiguration,@Inject(SUPABASE_HTTP) private readonly http:typeof fetch=fetch){}
 private active(){
  const key=this.config.presentationKey,expiresAt=this.config.presentationExpiresAt;
  return typeof key==='string'&&/^[a-f0-9]{32,128}$/i.test(key)&&key.length%2===0
   &&Boolean(this.config.presentationOwnerId&&this.config.presentationDeviceId)
   &&typeof expiresAt==='string'&&Number.isFinite(Date.parse(expiresAt))&&Date.now()<Date.parse(expiresAt);
 }
 private available(key:unknown){
  if(!this.active()){this.readings.clear();return false;}
  if(typeof key!=='string'||!/^[a-f0-9]{32,128}$/i.test(key)||key.length%2!==0)return false;
  // Fixed-length digests keep secret comparison independent of a matching prefix.
  const digest=(value:string)=>createHash('sha256').update(value.toLowerCase()).digest();
  return timingSafeEqual(digest(key),digest(this.config.presentationKey!));
 }
 record(accepted:unknown,payload:unknown){
  if(!this.active()){this.readings.clear();return;}
  if(!object(accepted)||accepted.ok!==true||accepted.duplicate===true
   ||accepted.user_id!==this.config.presentationOwnerId||accepted.device_id!==this.config.presentationDeviceId
   ||typeof accepted.timestamp!=='string'||!Number.isFinite(Date.parse(accepted.timestamp))
   ||(!Number.isSafeInteger(accepted.id)&&(typeof accepted.id!=='string'||!accepted.id.length||accepted.id.length>128))
   ||!object(payload)||!validTelemetry(payload))return;
  const id=String(accepted.id);if(this.readings.has(id))return;
  const quality:Record<string,Quality>={};
  for(const channel of channels){
   const source=object(payload.quality)&&object(payload.quality[channel])?payload.quality[channel]:{};
   const q:Quality={};
   if(typeof source.calibrated==='boolean')q.calibrated=source.calibrated;
   if(typeof source.estimated==='boolean')q.estimated=source.estimated;
   if(typeof source.method==='string'&&methods.has(source.method))q.method=source.method;
   if(typeof source.medium==='string'&&media.has(source.medium))q.medium=source.medium;
   quality[channel]=q;
  }
  this.readings.set(id,{ph:payload.ph as number|null,moisture:payload.moisture as number|null,temperature:payload.temperature as number|null,ec:payload.ec as number|null,timestamp:new Date(accepted.timestamp).toISOString(),quality});
  const ordered=[...this.readings.entries()].sort((a,b)=>Date.parse(a[1].timestamp)-Date.parse(b[1].timestamp));
  this.readings.clear();for(const [key,value] of ordered.slice(-120))this.readings.set(key,value);
 }
 read(key:unknown){
  if(!this.available(key))throw new NotFoundException('Presentación no disponible.');
  const readings=structuredClone([...this.readings.values()]);
  return {readings,updatedAt:readings.at(-1)?.timestamp??null,expiresAt:this.config.presentationExpiresAt,mode:'read-only' as const};
 }
 private safeContext(value:unknown):Record<string,unknown>{
  if(!object(value))return {};
  const context:Record<string,unknown>={};
  for(const key of ['parcel','region','district','planting','drainage','irrigation','notes','texture'])if(typeof value[key]==='string')context[key]=value[key];
  const preferences=value.presentationPreferences;
  if(object(preferences)){
   const safe:Record<string,unknown>={};
   for(const field of ['ecMethod','moistureMethod'])if(typeof preferences[field]==='string'&&preferences[field].length<=100)safe[field]=preferences[field];
   if(typeof preferences.interval==='number'&&[3,5,10,30].includes(preferences.interval))safe.interval=preferences.interval;
   if(object(preferences.thresholds)){
    const thresholds:Record<string,[number,number]>={};
    for(const channel of channels)if(validRange(preferences.thresholds[channel],limits[channel]))thresholds[channel]=[...preferences.thresholds[channel] as [number,number]];
    safe.thresholds=thresholds;
   }
   context.presentationPreferences=safe;
  }
  const geo=value.geoSelection;
  if(object(geo)&&geo.confirmed===true&&validSoilContext(geo.soil)){
   const source=geo.soil as unknown as Record<string,unknown>;
   const soil:Record<string,unknown>={};
   for(const key of ['lat','lon','depthCm','status','resolutionM','period'])if(['string','number'].includes(typeof source[key]))soil[key]=source[key];
   for(const key of ['bounds','cellBounds'])if(Array.isArray(source[key])&&(source[key] as unknown[]).every(item=>typeof item==='number'&&Number.isFinite(item)))soil[key]=[...source[key] as number[]];
   if(object(source.texture)){const texture:Record<string,unknown>={};for(const key of ['code','name','color'])if(['string','number'].includes(typeof source.texture[key]))texture[key]=source.texture[key];soil.texture=texture;}else soil.texture=null;
   if(object(source.source)){const origin:Record<string,unknown>={};for(const key of ['id','name','version','resolutionM','period','license','url'])if(['string','number'].includes(typeof source.source[key]))origin[key]=source.source[key];soil.source=origin;}
   context.geoSelection={confirmed:true,label:typeof geo.label==='string'?geo.label:'',...(typeof geo.selectedAt==='string'?{selectedAt:geo.selectedAt}:{}),...(typeof geo.savedAt==='string'?{savedAt:geo.savedAt}:{}),soil};
  }
  return context;
 }
 private safeReading(value:unknown,live=false):Record<string,unknown>|null{
  if(!object(value)||(live&&value.device_id!==this.config.presentationDeviceId)||!validTelemetry(value))return null;
  const source=value as Record<string,unknown>;
  const time=typeof source.timestamp==='string'?source.timestamp:source.captured_at;
  if(typeof time!=='string'||!Number.isFinite(Date.parse(time)))return null;
  const quality:Record<string,Quality>={};
  for(const channel of channels){
   const q=object(source.quality)&&object(source.quality[channel])?source.quality[channel]:{};
   quality[channel]={...(typeof q.calibrated==='boolean'?{calibrated:q.calibrated}:{}),...(typeof q.estimated==='boolean'?{estimated:q.estimated}:{}),...(typeof q.method==='string'&&methods.has(q.method)?{method:q.method}:{}),...(typeof q.medium==='string'&&media.has(q.medium)?{medium:q.medium}:{})};
  }
  const raw:Record<string,Record<string,number>>={};
  if(object(source.raw))for(const channel of ['ph','tds','moisture','temperature']){
   const signal=source.raw[channel];if(!object(signal))continue;
   const safe:Record<string,number>={};for(const field of ['adc','mv','ppm','gpio'])if(typeof signal[field]==='number'&&Number.isFinite(signal[field]))safe[field]=signal[field] as number;
   raw[channel]=safe;
  }
  const result:Record<string,unknown>={ph:source.ph,moisture:source.moisture,temperature:source.temperature,ec:source.ec,quality,raw,timestamp:new Date(time).toISOString(),device_id:this.config.presentationDeviceId};
  for(const field of ['captured_at','soil_captured_at','solution_captured_at'])if(typeof source[field]==='string'&&Number.isFinite(Date.parse(source[field])))result[field]=source[field];
  if(typeof source.solution_temperature_c==='number'&&Number.isFinite(source.solution_temperature_c))result.solution_temperature_c=source.solution_temperature_c;
  if(typeof source.sample_id==='string')result.sample_id=source.sample_id;
  return result;
 }
 private safeSession(value:unknown):Record<string,unknown>|null{
  if(!object(value))return null;
  if(typeof value.id!=='string'||value.device_id!==this.config.presentationDeviceId||!['soil','capture_soil','solution','capture_solution','finalized','cancelled'].includes(String(value.stage)))throw new ServiceUnavailableException('Muestra compartida inválida.');
  const result:Record<string,unknown>={id:value.id,device_id:value.device_id,stage:value.stage,context:this.safeContext(value.context)};
  for(const field of ['soil_snapshot','solution_snapshot','final_reading']){
   result[field]=value[field]===null||value[field]===undefined?null:this.safeReading(value[field]);
   if(value[field]!==null&&value[field]!==undefined&&!result[field])throw new ServiceUnavailableException('Captura compartida inválida.');
  }
  for(const field of ['created_at','updated_at','completed_at','soil_captured_at','solution_captured_at','command_requested_at','command_expires_at'])if(typeof value[field]==='string'&&Number.isFinite(Date.parse(value[field])))result[field]=value[field];
  if(typeof value.solution_temperature_c==='number'&&Number.isFinite(value.solution_temperature_c))result.solution_temperature_c=value.solution_temperature_c;
  if(typeof value.command_id==='string')result.command_id=value.command_id;
  if(['capture_soil','capture_solution'].includes(String(value.action)))result.action=value.action;
  if(value.last_error==='assignment_changed')result.last_error=value.last_error;
  return result;
 }
 private async rpc(name:string,body:unknown,token=''){
  if(!this.config.supabaseUrl||!this.config.supabasePublishableKey)throw new ServiceUnavailableException('Presentación temporalmente no disponible.');
  let response:Response;
  try{response=await this.http(new URL('/rest/v1/rpc/'+name,this.config.supabaseUrl),{method:'POST',headers:{apikey:this.config.supabasePublishableKey,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(12000)});}
  catch{throw new ServiceUnavailableException('No se pudo actualizar la presentación.');}
  let value:unknown;try{value=await response.json();}catch{throw new ServiceUnavailableException('Respuesta compartida incompleta.');}
  if(!response.ok){if([401,403,404].includes(response.status)||(object(value)&&value.code==='42501'))throw new NotFoundException('Presentación no disponible.');throw new ServiceUnavailableException('No se pudo actualizar la presentación.');}
  if(!object(value))throw new NotFoundException('Presentación no disponible.');
  return value;
 }
 private async loadDashboard(key:string){
  const source=await this.rpc('read_shared_dashboard',{p_share_key:key});
  if(!Array.isArray(source.readings)||source.readings.length>500||!object(source.sampling)||!Array.isArray(source.sampling.devices)||!Array.isArray(source.criteria)||!source.criteria.length||!source.criteria.every(crop=>object(crop)&&typeof crop.name==='string'&&typeof crop.scientificName==='string'&&Array.isArray(crop.textures)))throw new ServiceUnavailableException('Datos compartidos inválidos.');
  const expiresAt=typeof source.expiresAt==='string'?source.expiresAt:this.config.presentationExpiresAt!;
  if(!Number.isFinite(Date.parse(expiresAt))||Date.parse(expiresAt)<=Date.now())throw new NotFoundException('Presentación no disponible.');
  const readings=source.readings.map(row=>this.safeReading(row,true));
  if(readings.some(row=>!row))throw new ServiceUnavailableException('Lecturas compartidas inválidas.');
  readings.sort((a,b)=>Date.parse(a!.timestamp as string)-Date.parse(b!.timestamp as string));
  const latest=source.latest?this.safeReading(source.latest,true):readings.at(-1)||null;
  if(source.latest&&!latest)throw new ServiceUnavailableException('Última lectura compartida inválida.');
  const session=this.safeSession(source.sampling.session),latestFinalized=this.safeSession(source.sampling.latestFinalized);
  const devices=source.sampling.devices.map(device=>{
   if(!object(device)||device.id!==this.config.presentationDeviceId)throw new ServiceUnavailableException('Dispositivo compartido inválido.');
   return {id:device.id,label:typeof device.label==='string'?device.label:'ESP32',serial_number:typeof device.serial_number==='string'?device.serial_number:''};
  });
  const context=this.safeContext(source.context);
  const sampleContext=session?this.safeContext(session.context):context;
  let analysis:Record<string,unknown>;
  if(session&&session.stage!=='finalized')analysis={catalogVersion:4,analysisMode:'numeric_ranges',source:'sampling-session',samplingSession:session,samplingPending:true,reading:null,context:sampleContext,results:[]};
  else{
   const reading=session?session.final_reading:latest;
   if(session&&!reading)throw new ServiceUnavailableException('Muestra finalizada compartida inválida.');
   const previousEC=!session&&reading&&!Number.isFinite((reading as Record<string,unknown>).ec)&&source.previousEC?this.safeReading(source.previousEC,true):null;
   analysis={catalogVersion:4,analysisMode:'numeric_ranges',source:session?'sampling-session':'live-telemetry',samplingSession:session,samplingPending:false,criteriaOrigin:'catalogo_configurado_usuario',reading,previousEC,ecHistoryStatus:session||!reading||Number.isFinite((reading as Record<string,unknown>).ec)?'not-needed':previousEC?'found':'missing',context:sampleContext,results:assessNumericCatalog(reading,source.criteria,sampleContext)};
  }
  return {readings,latest,sampling:{devices,session,latestFinalized},context,analysis,expiresAt:new Date(Math.min(Date.parse(expiresAt),Date.parse(this.config.presentationExpiresAt!))).toISOString(),mode:'read-only',truncated:source.truncated===true};
 }
 async dashboard(key:unknown):Promise<Record<string,unknown>>{
  if(!this.available(key))throw new NotFoundException('Presentación no disponible.');
  if(this.dashboardCache&&Date.now()-this.dashboardCache.time<3000&&Date.parse(this.dashboardCache.value.expiresAt as string)>Date.now())return structuredClone(this.dashboardCache.value);
  if(this.dashboardFlight)return structuredClone(await this.dashboardFlight);
  const epoch=this.dashboardEpoch,work=this.loadDashboard(String(key));this.dashboardFlight=work;
  try{const value=await work;if(epoch===this.dashboardEpoch)this.dashboardCache={value,time:Date.now()};return structuredClone(value);}
  finally{if(this.dashboardFlight===work)this.dashboardFlight=null;}
 }
 async updateContext(ownerId:string,token:string,value:unknown){
  if(!this.active())throw new NotFoundException('Presentación no disponible.');
  if(ownerId!==this.config.presentationOwnerId)throw new ForbiddenException('Solo el propietario puede compartir el contexto.');
  if(!object(value)||Buffer.byteLength(JSON.stringify(value),'utf8')>8192)throw new BadRequestException('Contexto compartido inválido.');
  const geo=value.geoSelection;if(geo!==undefined&&(!object(geo)||geo.confirmed!==true||!validSoilContext(geo.soil)))throw new BadRequestException('Ubicación compartida inválida.');
  const context=this.safeContext(value);
  await this.rpc('update_shared_dashboard_context',{p_share_key:this.config.presentationKey,p_context:context},token);
  this.dashboardEpoch++;this.dashboardCache=null;this.dashboardFlight=null;
  return {ok:true,context};
 }
}
