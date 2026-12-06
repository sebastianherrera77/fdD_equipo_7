import {BadRequestException,ForbiddenException,Inject,Injectable,NotFoundException,ServiceUnavailableException,UnauthorizedException} from '@nestjs/common';
import type {Request,Response} from 'express';
import {APP_CONFIG,type AppConfiguration} from '../config/configuration.js';
import {SUPABASE_HTTP} from '../supabase/supabase.service.js';
export interface Account {user:{id:string;email:string};profile:{id:string;display_name:string;status:'pending'|'approved'|'suspended'};}
const COOKIE='allpatech_access';
@Injectable()
export class AuthService {
 constructor(@Inject(APP_CONFIG) private readonly config:AppConfiguration,@Inject(SUPABASE_HTTP) private readonly http:typeof fetch){}
 enabled(){return Boolean(this.config.supabaseUrl&&this.config.supabasePublishableKey);}
 origin(){return this.config.appUrl;}
 assertOrigin(request:Request){const origin=request.headers.origin;if(typeof origin!=='string'||(origin!==this.config.appUrl&&!this.config.allowedOrigins?.includes(origin)))throw new ForbiddenException('Origen de la solicitud no permitido.');}
 token(request:Request){const cookie=request.headers.cookie?.split(';').map(x=>x.trim()).find(x=>x.startsWith(COOKIE+'='));if(!cookie)return '';try{return decodeURIComponent(cookie.slice(COOKIE.length+1));}catch{return '';}}
 private async api(path:string,{method='GET',body,token}: {method?:string;body?:unknown;token?:string}={}){
  if(!this.enabled())throw new ServiceUnavailableException('Supabase no está configurado.');
  try{return await this.http(new URL(path,this.config.supabaseUrl),{method,headers:{apikey:this.config.supabasePublishableKey!,'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(10000)});}
  catch{throw new ServiceUnavailableException('No se pudo contactar con Supabase. Inténtalo de nuevo.');}
 }
 private credentials(input:unknown){
  if(!input||typeof input!=='object')throw new BadRequestException('Completa correo y contraseña.');
  const data=input as Record<string,unknown>;
  if(typeof data.email!=='string'||data.email.length>254||!/^\S+@\S+\.\S+$/.test(data.email.trim())||typeof data.password!=='string'||data.password.length<8||data.password.length>256)throw new BadRequestException('Introduce un correo válido y una contraseña de 8 a 256 caracteres.');
  return {email:data.email.trim(),password:data.password};
 }
 async signup(input:unknown){
  const credentials=this.credentials(input),displayName=typeof (input as Record<string,unknown>).display_name==='string'?String((input as Record<string,unknown>).display_name).trim().slice(0,120):'';
  const response=await this.api('/auth/v1/signup?redirect_to='+encodeURIComponent(this.config.appUrl+'/'),{method:'POST',body:{...credentials,data:{display_name:displayName}}});
  if(!response.ok){if(response.status===429)throw new BadRequestException('Supabase limitó los intentos. Espera unos minutos antes de repetir.');throw new BadRequestException('No se pudo completar el registro. Revisa los datos o inicia sesión si ya tienes cuenta.');}
  // No se devuelve la respuesta de Auth para evitar revelar si el correo ya existe.
  return {status:'confirmation-required',message:'Si el registro es válido, recibirás un correo para confirmar tu cuenta. La aprobación de AllpaTech es un paso posterior.'};
 }
 async login(input:unknown,response:Response){
  const result=await this.api('/auth/v1/token?grant_type=password',{method:'POST',body:this.credentials(input)});
  if(!result.ok)throw new UnauthorizedException('No se pudo iniciar sesión. Revisa tus datos y confirma primero tu correo.');
  const session=await result.json() as {access_token?:string;expires_in?:number};
  if(typeof session.access_token!=='string')throw new ServiceUnavailableException('Respuesta de sesión inválida.');
  await this.user(session.access_token);this.setSession(response,session.access_token,session.expires_in);
  return {status:'signed-in'};
 }
 async confirm(input:unknown,response:Response){
  const token=input&&typeof input==='object'?(input as Record<string,unknown>).access_token:undefined;
  if(typeof token!=='string'||token.length>12000)throw new BadRequestException('Enlace de confirmación inválido.');
  await this.user(token);this.setSession(response,token);return {status:'signed-in'};
 }
 private setSession(response:Response,token:string,expiresIn=3600){response.cookie(COOKIE,token,{httpOnly:true,secure:this.config.appUrl.startsWith('https:'),sameSite:'lax',path:'/',maxAge:Math.max(1,Math.min(Number(expiresIn)||3600,3600))*1000});}
 async logout(request:Request,response:Response){const token=this.token(request);try{if(token)await this.api('/auth/v1/logout?scope=local',{method:'POST',token});}finally{response.clearCookie(COOKIE,{httpOnly:true,secure:this.config.appUrl.startsWith('https:'),sameSite:'lax',path:'/'});}return {status:'signed-out'};}
 private async user(token:string){
  if(!token)throw new UnauthorizedException('Inicia sesión para continuar.');
  const response=await this.api('/auth/v1/user',{token});
  if(!response.ok)throw new UnauthorizedException('Tu sesión expiró. Vuelve a iniciar sesión.');
  const user=await response.json() as {id?:string;email?:string;email_confirmed_at?:string};
  if(typeof user.id!=='string'||!user.email_confirmed_at)throw new UnauthorizedException('Confirma tu correo para continuar.');
  return {id:user.id,email:user.email||''};
 }
 async account(request:Request):Promise<Account>{
  const token=this.token(request),user=await this.user(token);
  const response=await this.api('/rest/v1/profiles?select=id,display_name,status&id=eq.'+encodeURIComponent(user.id),{token});
  if(!response.ok)throw new ServiceUnavailableException('No se pudo consultar el estado de tu cuenta.');
  const profiles=await response.json() as Account['profile'][];const profile=profiles[0];
  if(!profile||profile.id!==user.id||!['pending','approved','suspended'].includes(profile.status))throw new ServiceUnavailableException('Tu perfil todavía no está disponible.');
  return {user,profile};
 }
 async approved(request:Request){const account=await this.account(request);if(account.profile.status!=='approved')throw new ForbiddenException(account.profile.status==='suspended'?'Tu cuenta está suspendida.':'Tu cuenta está pendiente de aprobación.');return account;}
 async readings(request:Request,limit:number){
  await this.approved(request);
  const response=await this.api(`/rest/v1/measurements?select=ph,moisture,temperature,ec,measured_at&order=measured_at.desc&limit=${limit}`,{token:this.token(request)});
  if(!response.ok)throw new ServiceUnavailableException('No se pudieron consultar tus mediciones.');
  const readings=await response.json() as Array<{ph:number;moisture:number;temperature:number;ec:number;measured_at:string}>;
  return readings.map(({measured_at,...r})=>({...r,timestamp:measured_at}));
 }
 async latest(request:Request){const readings=await this.readings(request,1);if(!readings.length)throw new NotFoundException('Tu cuenta todavía no tiene mediciones.');return readings[0];}
}
