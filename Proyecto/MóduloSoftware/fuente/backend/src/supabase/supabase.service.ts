import {Inject,Injectable} from '@nestjs/common';
import {APP_CONFIG,type AppConfiguration} from '../config/configuration.js';
export const SUPABASE_HTTP=Symbol('SUPABASE_HTTP');
export interface ConnectionReport {status:'connected'|'not-configured'|'unavailable'|'rejected';checkedAt:string;scope:'auth-api';storage:'supabase'|'local-file';databaseWritesVerified:false;}
@Injectable()
export class SupabaseService {
 private cached?:{until:number;report:ConnectionReport};
 private pending?:Promise<ConnectionReport>;
 constructor(@Inject(APP_CONFIG) private readonly config:AppConfiguration,@Inject(SUPABASE_HTTP) private readonly http:typeof fetch){}
 check():Promise<ConnectionReport>{
  if(this.cached&&this.cached.until>Date.now())return Promise.resolve(this.cached.report);
  if(this.pending)return this.pending;
  this.pending=this.probe().then(report=>{this.cached={until:Date.now()+30000,report};return report;}).finally(()=>{this.pending=undefined;});
  return this.pending;
 }
 private async probe():Promise<ConnectionReport>{
  const result=(status:ConnectionReport['status']):ConnectionReport=>({status,checkedAt:new Date().toISOString(),scope:'auth-api',storage:this.config.supabaseUrl?'supabase':'local-file',databaseWritesVerified:false});
  if(!this.config.supabaseUrl||!this.config.supabasePublishableKey)return result('not-configured');
  try{
   const response=await this.http(new URL('/auth/v1/settings',this.config.supabaseUrl),{headers:{apikey:this.config.supabasePublishableKey,Accept:'application/json'},signal:AbortSignal.timeout(5000),redirect:'error'});
   if(response.status===401||response.status===403)return result('rejected');
   if(!response.ok)return result('unavailable');
   const body:unknown=await response.json();
   return result(body&&typeof body==='object'&&('external' in body && body.external!==null && typeof body.external==='object')?'connected':'unavailable');
  }catch{return result('unavailable');}
 }
}
