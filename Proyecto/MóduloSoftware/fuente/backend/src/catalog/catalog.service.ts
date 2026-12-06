import {BadRequestException,Inject,Injectable,ServiceUnavailableException} from '@nestjs/common';
import type {Request} from 'express';
import {APP_CONFIG,type AppConfiguration} from '../config/configuration.js';
import {AuthService} from '../auth/auth.service.js';
import {SUPABASE_HTTP} from '../supabase/supabase.service.js';

const columns='id,nombre_comun,nombre_cientifico,zona_agroecologica,estado_catalogo,analisis_habilitado,requerimientos(cultivo_id,parametro,tipo_limite,valor_min,valor_max,unidad,metodo,medio,periodo,estado_dato,comparacion_habilitada,contexto),texturas(cultivo_id,textura_usda,estado_dato,comparacion_habilitada,contexto),revision_pendiente(cultivo_id,parametro,motivo,contexto)';
type RecordValue=Record<string,unknown>;
function record(value:unknown):value is RecordValue{return Boolean(value)&&typeof value==='object'&&!Array.isArray(value);}
function validCrop(value:unknown):boolean{
 if(!record(value)||!Number.isSafeInteger(value.id)||Number(value.id)<=0||typeof value.nombre_comun!=='string'||!value.nombre_comun.trim()||!['borrador','publicado','retirado'].includes(String(value.estado_catalogo))||typeof value.analisis_habilitado!=='boolean')return false;
 for(const relation of ['requerimientos','texturas','revision_pendiente']){
  if(!Array.isArray(value[relation])||!(value[relation] as unknown[]).every(child=>record(child)&&child.cultivo_id===value.id))return false;
 }
 return (value.requerimientos as RecordValue[]).every(r=>
  [r.valor_min,r.valor_max].every(n=>n===null||(typeof n==='number'&&Number.isFinite(n)))&&
  typeof r.parametro==='string'&&typeof r.tipo_limite==='string'&&typeof r.estado_dato==='string'&&typeof r.comparacion_habilitada==='boolean');
}

@Injectable()
export class CatalogService {
 constructor(@Inject(APP_CONFIG) private readonly config:AppConfiguration,private readonly auth:AuthService,@Inject(SUPABASE_HTTP) private readonly http:typeof fetch){}
 private integer(raw:unknown,fallback:number,min:number,max:number){
  if(raw===undefined)return fallback;
  if(typeof raw!=='string'||!/^\d+$/.test(raw))throw new BadRequestException('Paginación de catálogo inválida.');
  const n=Number(raw);if(!Number.isSafeInteger(n)||n<min||n>max)throw new BadRequestException('Paginación de catálogo fuera de rango.');return n;
 }
 async list(request:Request,rawLimit:unknown,rawOffset:unknown){
  if(!this.auth.enabled())throw new ServiceUnavailableException('El catálogo estructurado requiere Supabase configurado.');
  await this.auth.approved(request);
  const limit=this.integer(rawLimit,100,1,200),offset=this.integer(rawOffset,0,0,1_000_000);
  const url=new URL('/rest/v1/cultivos',this.config.supabaseUrl);
  url.search=new URLSearchParams({select:columns,order:'id.asc',limit:String(limit+1),offset:String(offset)}).toString();
  let response:Response;
  try{response=await this.http(url,{headers:{apikey:this.config.supabasePublishableKey!,Authorization:`Bearer ${this.auth.token(request)}`,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(10000)});}
  catch{throw new ServiceUnavailableException('No se pudo contactar con el catálogo de Supabase.');}
  if(!response.ok)throw new ServiceUnavailableException('No se pudo consultar el catálogo. Revisa las tablas y permisos de FD7.');
  let data:unknown;try{data=await response.json();}catch{throw new ServiceUnavailableException('Respuesta de catálogo inválida.');}
  if(!Array.isArray(data)||data.length>limit+1||!data.every(validCrop)||new Set(data.map(c=>c.id)).size!==data.length)throw new ServiceUnavailableException('El catálogo contiene datos con un formato inesperado.');
  // RLS controla la visibilidad, incluidos borradores del administrador. Nunca se
  // adapta este catálogo al evaluador v2 ni se transforman umbrales en óptimos.
  return {version:3,source:'supabase',purpose:'catalog-review',automaticAnalysisEnabled:false,crops:data.slice(0,limit),pagination:{limit,offset,hasMore:data.length>limit}};
 }
}
