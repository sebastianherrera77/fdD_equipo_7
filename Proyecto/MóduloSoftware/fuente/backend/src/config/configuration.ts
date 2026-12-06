import {fileURLToPath} from 'node:url';
import path from 'node:path';
export const PROJECT_ROOT=fileURLToPath(new URL('../../../',import.meta.url));
export const APP_CONFIG=Symbol('APP_CONFIG');
export interface AppConfiguration {host:string;port:number;environment:string;deviceToken?:string;runtimeDirectory:string;catalogFile:string;frontendDirectory:string;supabaseUrl?:string;supabasePublishableKey?:string;appUrl:string;allowedOrigins?:string[];presentationKey?:string;presentationOwnerId?:string;presentationDeviceId?:string;presentationExpiresAt?:string;}
export type AppOverrides=Partial<AppConfiguration>;
function normalizeOrigin(value:string,label:string,environment:string):string{
 let url:URL;try{url=new URL(value);}catch{throw new Error(label+' no es válida.');}
 if(url.username||url.password||url.search||url.hash||url.pathname!=='/'||!['http:','https:'].includes(url.protocol)||(environment==='production'&&url.protocol!=='https:'))throw new Error(label+' debe ser un origen válido; producción requiere HTTPS.');
 return url.origin;
}
export function validateEnvironment(env:Record<string,unknown>):Record<string,unknown>{
 const port=Number(env.PORT??3000);
 if(!Number.isInteger(port)||port<1||port>65535)throw new Error('PORT debe ser un entero entre 1 y 65535.');
 const environment=String(env.NODE_ENV??'development');
 if(!['development','test','production'].includes(environment))throw new Error('NODE_ENV debe ser development, test o production.');
 const host=String(env.HOST??'0.0.0.0').trim();
 if(!host||/[\s/]/.test(host))throw new Error('HOST debe ser una dirección o nombre válido.');
 const supabaseUrl=String(env.SUPABASE_URL??'').trim(),key=String(env.SUPABASE_PUBLISHABLE_KEY??'').trim();
 const appUrl=normalizeOrigin(String(env.APP_URL??`http://localhost:${port}`),'APP_URL',environment);
 const extraOrigins=String(env.APP_ALLOWED_ORIGINS??'').split(',').map(value=>value.trim()).filter(Boolean);
 if(extraOrigins.length>16)throw new Error('APP_ALLOWED_ORIGINS admite hasta 16 orígenes explícitos.');
 const allowedOrigins=[...new Set(extraOrigins.map(value=>normalizeOrigin(value,'APP_ALLOWED_ORIGINS',environment)))];
 const presentationFields=['PRESENTATION_KEY','PRESENTATION_OWNER_ID','PRESENTATION_DEVICE_ID','PRESENTATION_EXPIRES_AT'];
 const presentation=Object.fromEntries(presentationFields.map(name=>[name,String(env[name]??'').trim()]));
 if(presentationFields.some(name=>presentation[name])){
  if(presentationFields.some(name=>!presentation[name]))throw new Error('Completa los cuatro ajustes PRESENTATION para compartir mediciones.');
  if(!/^[a-f0-9]{64}$/i.test(presentation.PRESENTATION_KEY))throw new Error('PRESENTATION_KEY debe contener 64 caracteres hexadecimales.');
  for(const name of ['PRESENTATION_OWNER_ID','PRESENTATION_DEVICE_ID'])if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(presentation[name]))throw new Error(name+' debe ser un UUID válido.');
  if(!Number.isFinite(Date.parse(presentation.PRESENTATION_EXPIRES_AT)))throw new Error('PRESENTATION_EXPIRES_AT debe ser una fecha válida.');
 }
 if(Boolean(supabaseUrl)!==Boolean(key))throw new Error('Completa SUPABASE_URL y SUPABASE_PUBLISHABLE_KEY juntas.');
 if(supabaseUrl){
  let url:URL;try{url=new URL(supabaseUrl);}catch{throw new Error('SUPABASE_URL no es una URL válida.');}
  if(url.protocol!=='https:'||!(/^[a-z0-9-]+\.supabase\.co$/i).test(url.hostname)||url.port||url.username||url.password||url.search||url.hash||url.pathname!=='/')throw new Error('SUPABASE_URL debe ser la URL HTTPS raíz del proyecto alojado en supabase.co.');
  if(!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key))throw new Error('SUPABASE_PUBLISHABLE_KEY debe ser una clave publicable sb_publishable_. No uses claves secretas.');
 }
 return {...env,...presentation,PORT:port,NODE_ENV:environment,HOST:host,APP_URL:appUrl,APP_ALLOWED_ORIGINS:allowedOrigins.join(',')};
}
export function resolveConfiguration(env:Record<string,unknown>,overrides:AppOverrides={}):AppConfiguration{
 const normalized=validateEnvironment(env);
 const resolve=(key:string,fallback:string)=>path.resolve(PROJECT_ROOT,String(env[key]??fallback));
 return {host:String(normalized.HOST),port:Number(normalized.PORT),environment:String(normalized.NODE_ENV),deviceToken:typeof env.DEVICE_TOKEN==='string'&&env.DEVICE_TOKEN?env.DEVICE_TOKEN:undefined,runtimeDirectory:resolve('RUNTIME_DIRECTORY','runtime'),catalogFile:resolve('CATALOG_FILE','data/soils.json'),frontendDirectory:resolve('FRONTEND_DIRECTORY','dist'),supabaseUrl:String(env.SUPABASE_URL??'').trim()||undefined,supabasePublishableKey:String(env.SUPABASE_PUBLISHABLE_KEY??'').trim()||undefined,appUrl:String(normalized.APP_URL),allowedOrigins:String(normalized.APP_ALLOWED_ORIGINS).split(',').filter(Boolean),presentationKey:String(normalized.PRESENTATION_KEY)||undefined,presentationOwnerId:String(normalized.PRESENTATION_OWNER_ID)||undefined,presentationDeviceId:String(normalized.PRESENTATION_DEVICE_ID)||undefined,presentationExpiresAt:String(normalized.PRESENTATION_EXPIRES_AT)||undefined,...overrides};
}
