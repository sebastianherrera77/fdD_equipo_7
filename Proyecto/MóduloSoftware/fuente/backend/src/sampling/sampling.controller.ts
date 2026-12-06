import {BadRequestException,Body,ConflictException,Controller,ForbiddenException,Get,Inject,NotFoundException,Param,Post,Query,Req,ServiceUnavailableException,UnauthorizedException} from '@nestjs/common';
import type {Request} from 'express';
import {APP_CONFIG,type AppConfiguration} from '../config/configuration.js';
import {AuthService} from '../auth/auth.service.js';
import {SUPABASE_HTTP} from '../supabase/supabase.service.js';
import {validTelemetry} from '../../../shared/telemetry.js';
import {validSoilContext} from '../../../shared/geo.js';

const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const object=(value:unknown):value is Record<string,unknown>=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value);
@Controller('api')
export class SamplingController {
 constructor(@Inject(APP_CONFIG) private readonly config:AppConfiguration,private readonly auth:AuthService,@Inject(SUPABASE_HTTP) private readonly http:typeof fetch){}
 private async api(path:string,token:string,body?:unknown){
  if(!this.auth.enabled())throw new ServiceUnavailableException('Supabase no está configurado.');
  let response:Response;
  try{response=await this.http(new URL('/rest/v1/'+path,this.config.supabaseUrl),{method:body===undefined?'GET':'POST',headers:{apikey:this.config.supabasePublishableKey!,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(10000)});}
  catch{throw new ServiceUnavailableException('No se pudo contactar con el registro de muestras.');}
  let result:unknown;try{result=await response.json();}catch{throw new ServiceUnavailableException('Respuesta de muestras incompleta.');}
  if(!response.ok){
   const code=object(result)?result.code:undefined,message=object(result)&&typeof result.message==='string'?result.message:'';
   if(response.status===401)throw new UnauthorizedException('Credencial o sesión no válida.');
   if(response.status===403||code==='42501')throw new ForbiddenException('No tienes acceso al dispositivo o su asignación ya no está activa.');
   if(code==='55000'||response.status===409||code==='23505'){
    if(message.includes('offline'))throw new ConflictException('El dispositivo no envía datos recientes. Enciéndelo y espera la conexión.');
    if(message.includes('expired'))throw new ConflictException('La captura venció o ya no corresponde a esta etapa. Actualiza y vuelve a capturar.');
    throw new ConflictException('La muestra cambió de etapa o no está lista para esta captura. Actualiza su estado.');
   }
   if(code==='22023'||code==='22P02'||code==='23514'||response.status===400)throw new BadRequestException('La captura no contiene las lecturas necesarias para esta etapa.');
   throw new ServiceUnavailableException('No se pudo completar la operación de muestreo.');
  }
  return result;
 }
 private deviceToken(request:Request){const token=request.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];if(!token)throw new UnauthorizedException('Credencial de dispositivo requerida.');return token;}
 private id(value:unknown,label='Identificador'){if(typeof value!=='string'||!uuid.test(value))throw new BadRequestException(label+' inválido.');return value;}
 private async deviceList(request:Request){
  const account=await this.auth.approved(request);
  const rows=await this.api(`device_assignments?select=device_id,devices(id,label,serial_number,state)&user_id=eq.${encodeURIComponent(account.user.id)}&ended_at=is.null&order=started_at.desc`,this.auth.token(request));
  if(!Array.isArray(rows))throw new ServiceUnavailableException('Lista de dispositivos inválida.');
  const devices=rows.map(row=>object(row)&&object(row.devices)?row.devices:null).filter((d):d is Record<string,unknown>=>d!==null&&d.state==='active'&&typeof d.id==='string'&&uuid.test(d.id));
  return devices.map(({id,label,serial_number})=>({id,label,serial_number}));
 }
 @Get('sampling') async state(@Req() request:Request,@Query('device_id') rawDevice?:string){
  const devices=await this.deviceList(request);
  const deviceId=rawDevice===undefined?devices[0]?.id:this.id(rawDevice,'Dispositivo');
  if(deviceId===undefined)return {devices,session:null,latestFinalized:null};
  if(!devices.some(d=>d.id===deviceId))throw new NotFoundException('Dispositivo no asignado a tu cuenta.');
  const base=`sampling_sessions?select=*&device_id=eq.${deviceId}&order=created_at.desc,id.desc&limit=1`;
  const [sessions,finalized]=await Promise.all([this.api(base,this.auth.token(request)),this.api(base+'&stage=eq.finalized',this.auth.token(request))]);
  if(!Array.isArray(sessions)||!Array.isArray(finalized))throw new ServiceUnavailableException('Respuesta de muestras inválida.');
  return {devices,session:sessions[0]||null,latestFinalized:finalized[0]||null};
 }
 @Post('sampling/start') async start(@Req() request:Request,@Body() body:unknown){
  this.auth.assertOrigin(request);await this.auth.approved(request);
  if(!object(body)||!object(body.context)||Buffer.byteLength(JSON.stringify(body.context),'utf8')>8192)throw new BadRequestException('Contexto de muestra inválido.');
  const geo=body.context.geoSelection;
  if(geo!==undefined&&(!object(geo)||geo.confirmed!==true||!validSoilContext(geo.soil)))throw new BadRequestException('Guarda una ubicación válida antes de iniciar la muestra.');
  return this.api('rpc/sampling_start',this.auth.token(request),{p_device_id:this.id(body.device_id,'Dispositivo'),p_context:body.context});
 }
 @Post('sampling/:id/action') async action(@Req() request:Request,@Param('id') sessionId:string,@Body() body:unknown){
  this.auth.assertOrigin(request);await this.auth.approved(request);
  if(!object(body)||!['capture_soil','capture_solution','cancel'].includes(String(body.action)))throw new BadRequestException('Acción de muestreo inválida.');
  return this.api('rpc/sampling_action',this.auth.token(request),{p_session_id:this.id(sessionId,'Muestra'),p_action:body.action,p_command_id:this.id(body.command_id,'Comando')});
 }
 @Get('device/sampling') async deviceState(@Req() request:Request){return this.api('rpc/device_sampling_state','',{p_token:this.deviceToken(request)});}
 @Post('device/sampling/ack') async acknowledge(@Req() request:Request,@Body() body:unknown){
  const token=this.deviceToken(request);
  if(!object(body)||!['capture_soil','capture_solution'].includes(String(body.action))||!validTelemetry(body.snapshot))throw new BadRequestException('Captura de muestra inválida.');
  const snapshot=body.snapshot as typeof body.snapshot & Record<string,unknown>;
  if(typeof snapshot.boot_id!=='string'||!/^[a-f0-9]{16,32}$/.test(snapshot.boot_id)||!Number.isSafeInteger(snapshot.sequence)||Number(snapshot.sequence)<0||!object(snapshot.raw))throw new BadRequestException('Identidad de captura inválida.');
  this.id(body.session_id,'Muestra');this.id(body.command_id,'Comando');
  if(body.action==='capture_soil'&&(!Number.isFinite(snapshot.moisture)||!Number.isFinite(snapshot.temperature)))throw new BadRequestException('Faltan humedad y temperatura del suelo.');
  if(body.action==='capture_solution'&&(!Number.isFinite(snapshot.ph)||!Number.isFinite(snapshot.ec)||typeof body.solution_temperature_c!=='number'||!Number.isFinite(body.solution_temperature_c)||body.solution_temperature_c<0||body.solution_temperature_c>50))throw new BadRequestException('Faltan pH, CE o temperatura de la solución.');
  return this.api('rpc/ack_sampling_capture','',{p_token:token,p_payload:body});
 }
}
