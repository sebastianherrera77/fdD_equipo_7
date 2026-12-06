import {BadRequestException,Body,Controller,Get,Inject,NotFoundException,Post,Query,Req,ServiceUnavailableException,UnauthorizedException} from '@nestjs/common';
import type {Request} from 'express';
import {APP_CONFIG,type AppConfiguration} from '../config/configuration.js';
import {AuthService,type Account} from '../auth/auth.service.js';
import {SUPABASE_HTTP} from '../supabase/supabase.service.js';
import {validTelemetry} from '../../../shared/telemetry.js';
import {assessNumericCatalog} from '../../../shared/analysis.js';
import {PresentationService} from '../presentation/presentation.service.js';
@Controller('api')
export class TelemetryController {
 constructor(@Inject(APP_CONFIG) private readonly config:AppConfiguration,private readonly auth:AuthService,@Inject(SUPABASE_HTTP) private readonly http:typeof fetch,private readonly presentation:PresentationService){}
 private async api(path:string,token:string,body?:unknown){
  if(!this.auth.enabled())throw new ServiceUnavailableException('Configura Supabase para recibir el dispositivo.');
  let response:Response;
  try{response=await this.http(new URL('/rest/v1/'+path,this.config.supabaseUrl),{method:body===undefined?'GET':'POST',headers:{apikey:this.config.supabasePublishableKey!,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(10000)});}
  catch{throw new ServiceUnavailableException('No se pudo contactar con Supabase.');}
  if(!response.ok){if(body!==undefined&&response.status===403)throw new UnauthorizedException('Dispositivo no autorizado o sin cuenta aprobada asignada.');throw new ServiceUnavailableException('No se pudo completar la operación en Supabase.');}
  return response.json();
 }
 @Post('device/telemetry') async ingest(@Req() request:Request,@Body() body:unknown){
  const token=request.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  if(!token)throw new UnauthorizedException('Credencial de dispositivo requerida.');
  const r=body as Record<string,unknown>;
  if(!validTelemetry(body)||typeof r.boot_id!=='string'||!/^[a-f0-9]{16,32}$/.test(r.boot_id)||!Number.isSafeInteger(r.sequence)||Number(r.sequence)<0||!r.raw||typeof r.raw!=='object'||Array.isArray(r.raw))throw new BadRequestException('Formato de telemetría inválido.');
  const result=await this.api('rpc/ingest_device_telemetry','',{p_token:token,p_payload:body});
  this.presentation.record(result,body);
  return result;
 }
 private async history(request:Request,limit:number,approvedAccount?:Account){
  const account=approvedAccount??await this.auth.approved(request);
  const rows=await this.api(`device_telemetry?select=ph,moisture,temperature,ec,quality,raw,measured_at,device_id&user_id=eq.${encodeURIComponent(account.user.id)}&id=not.is.null&order=measured_at.desc,id.desc&limit=${limit}`,this.auth.token(request));
  if(!Array.isArray(rows)||!rows.every(validTelemetry))throw new ServiceUnavailableException('Telemetría recibida con formato inválido.');
  return rows.map(row=>{const {measured_at,...r}=row as typeof row & {measured_at:string};return {...r,timestamp:measured_at};});
 }
 @Get('telemetry/history') async list(@Req() request:Request,@Query('limit') raw?:string){
  const limit=raw===undefined?500:Number(raw);if(!Number.isInteger(limit)||limit<1||limit>500)throw new BadRequestException('Límite inválido.');
  const rows=await this.history(request,limit+1);return {readings:rows.slice(0,limit).reverse(),limit,truncated:rows.length>limit};
 }
 @Get('telemetry/latest') async latest(@Req() request:Request){const reading=(await this.history(request,1))[0];if(!reading)throw new NotFoundException('Todavía no hay mediciones del dispositivo.');return reading;}
 @Post('analysis') async analyze(@Req() request:Request,@Body() body:unknown){
  this.auth.assertOrigin(request);
  const context=body&&typeof body==='object'&&!Array.isArray(body)?(body as Record<string,unknown>).context:undefined;
  if(!context||typeof context!=='object'||Array.isArray(context))throw new BadRequestException('Contexto de parcela inválido.');
  const account=await this.auth.approved(request);
  const sessions=await this.api(`sampling_sessions?select=id,device_id,stage,context,soil_snapshot,solution_snapshot,soil_captured_at,solution_captured_at,solution_temperature_c,final_reading,completed_at,created_at&user_id=eq.${encodeURIComponent(account.user.id)}&order=created_at.desc,id.desc&limit=1`,this.auth.token(request));
  if(!Array.isArray(sessions)||sessions.length>1)throw new ServiceUnavailableException('No se pudo identificar la muestra para analizar.');
  const samplingSession=sessions[0]||null;
  if(samplingSession){
   if(!['soil','capture_soil','solution','capture_solution','finalized','cancelled'].includes(samplingSession.stage))throw new ServiceUnavailableException('Estado de muestra inválido.');
   const snapshotContext=samplingSession.context&&typeof samplingSession.context==='object'&&!Array.isArray(samplingSession.context)?samplingSession.context:{};
   if(samplingSession.stage!=='finalized')return {catalogVersion:4,analysisMode:'numeric_ranges',source:'sampling-session',samplingSession,samplingPending:true,reading:null,context:snapshotContext,results:[]};
   const finalReading:Record<string,unknown>=samplingSession.final_reading;
   if(!finalReading||typeof finalReading.timestamp!=='string'||!Number.isFinite(Date.parse(finalReading.timestamp))||!validTelemetry(finalReading))throw new ServiceUnavailableException('La muestra finalizada contiene datos inválidos.');
   const catalog=await this.api('crop_criteria?select=criteria&active=eq.true&order=crop_id.asc&limit=200',this.auth.token(request));
   if(!Array.isArray(catalog)||!catalog.length)throw new ServiceUnavailableException('Catálogo no disponible.');
   return {catalogVersion:4,analysisMode:'numeric_ranges',source:'sampling-session',samplingSession,samplingPending:false,criteriaOrigin:'catalogo_configurado_usuario',reading:finalReading,previousEC:null,ecHistoryStatus:'not-needed',context:snapshotContext,results:assessNumericCatalog(finalReading,catalog.map(c=>c.criteria),snapshotContext)};
  }
  const readings=await this.history(request,1,account);
  const reading=readings[0]||null;
  let previousEC:Record<string,unknown>|null=null;
  let ecHistoryStatus='not-needed';
  const deviceId=(reading as {device_id?:unknown}|null)?.device_id;
  if(reading&&!Number.isFinite(reading.ec)&&typeof deviceId==='string'&&/^[a-f0-9-]{36}$/i.test(deviceId)){
   try{
    const rows=await this.api(`device_telemetry?select=ph,moisture,temperature,ec,quality,raw,measured_at,device_id&device_id=eq.${encodeURIComponent(deviceId)}&ec=not.is.null&order=measured_at.desc,id.desc&limit=1`,this.auth.token(request));
    const row=Array.isArray(rows)?rows.find(r=>r.device_id===deviceId&&typeof r.measured_at==='string'&&validTelemetry(r)&&Number.isFinite(r.ec)):null;
    previousEC=row?{...row,timestamp:row.measured_at}:null;
    ecHistoryStatus=previousEC?'found':'missing';
   }catch{ecHistoryStatus='unavailable';}
  }
  const catalog=await this.api('crop_criteria?select=criteria&active=eq.true&order=crop_id.asc&limit=200',this.auth.token(request));
  if(!Array.isArray(catalog)||!catalog.length)throw new ServiceUnavailableException('Catálogo no disponible.');
  return {catalogVersion:4,analysisMode:'numeric_ranges',source:'live-telemetry',samplingSession:null,samplingPending:false,criteriaOrigin:'catalogo_configurado_usuario',reading,previousEC,ecHistoryStatus,context,results:assessNumericCatalog(reading,catalog.map(c=>c.criteria),context as Record<string,unknown>)};
 }
}
