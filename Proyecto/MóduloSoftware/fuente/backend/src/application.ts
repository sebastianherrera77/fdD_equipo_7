import 'reflect-metadata';
import {NestFactory} from '@nestjs/core';
import type {NestExpressApplication} from '@nestjs/platform-express';
import express,{type Request,type Response,type NextFunction} from 'express';
import {AppModule} from './app.module.js';
import {HttpErrorFilter} from './http-error.filter.js';
import {APP_CONFIG,type AppConfiguration,type AppOverrides} from './config/configuration.js';
import {OpenLandMapRaster,type RasterReader} from './geo/geo.service.js';
export async function createApplication(overrides:AppOverrides={},http:typeof fetch=globalThis.fetch,raster:RasterReader=new OpenLandMapRaster()){
 const app=await NestFactory.create<NestExpressApplication>(AppModule.register(overrides,http,raster),{bodyParser:false,logger:overrides.environment==='test'?false:['error','warn','log'],abortOnError:false});
 const config=app.get<AppConfiguration>(APP_CONFIG);
 app.getHttpAdapter().getInstance().disable('x-powered-by');
 // Short presentation link is available only from this PC or an explicitly
 // configured private LAN. The destination carries a read-only, expiring key.
 const localIPv4=(ip:string)=>ip.startsWith('::ffff:')?ip.slice(7):ip;
 const presentationNetworks=[config.appUrl,...config.allowedOrigins??[]].map(origin=>new URL(origin).hostname).filter(host=>/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)&&/^\d+\.\d+\.\d+\.\d+$/.test(host)).map(host=>host.split('.').slice(0,3).join('.'));
 app.getHttpAdapter().getInstance().get('/presentacion',(req:Request,res:Response)=>{
  const ip=localIPv4(req.ip||''),local=ip==='127.0.0.1'||ip==='::1'||presentationNetworks.includes(ip.split('.').slice(0,3).join('.'));
  res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');
  if(!local||!config.presentationKey||!config.presentationExpiresAt||Date.now()>=Date.parse(config.presentationExpiresAt)){res.status(404).send('Vista compartida no disponible.');return;}
  res.redirect(302,'/presentation.html#'+config.presentationKey);
 });
 app.use('/api',(_req:Request,res:Response,next:NextFunction)=>{res.setHeader('Cache-Control','no-store');next();});
 app.use('/api/sampling/start',express.json({limit:'12kb',strict:false}));
 app.use('/api/presentation/context',express.json({limit:'12kb',strict:false}));
 app.use('/api/device/sampling/ack',express.json({limit:'8kb',strict:false}));
 app.use(express.json({limit:'4kb',strict:false}));
 const samplingAttempts=new Map<string,{count:number;until:number}>();
 app.use(['/api/sampling','/api/device/sampling'],(req:Request,res:Response,next:NextFunction)=>{
  const now=Date.now();for(const [key,entry] of samplingAttempts)if(entry.until<now)samplingAttempts.delete(key);
  const key=req.ip||'unknown';let entry=samplingAttempts.get(key);
  if(!entry){if(samplingAttempts.size>=10000){res.status(429).json({error:'Servicio ocupado.'});return;}entry={count:0,until:now+60000};samplingAttempts.set(key,entry);}
  if(++entry.count>120){res.status(429).json({error:'Espera antes de repetir las consultas de muestreo.'});return;}next();
 });
 const deviceAttempts=new Map<string,{count:number;until:number}>();
 app.use('/api/device/telemetry',(req:Request,res:Response,next:NextFunction)=>{
  const now=Date.now();for(const [key,entry] of deviceAttempts)if(entry.until<now)deviceAttempts.delete(key);
  const key=req.ip||'unknown';let entry=deviceAttempts.get(key);
  if(!entry){if(deviceAttempts.size>=10000){res.status(429).json({error:'Servicio ocupado.'});return;}entry={count:0,until:now+60000};deviceAttempts.set(key,entry);}
  if(++entry.count>30){res.status(429).json({error:'Demasiados envíos.'});return;}next();
 });
 const geoAttempts=new Map<string,{count:number;until:number}>();
 app.use('/api/geo',(req:Request,res:Response,next:NextFunction)=>{
  const now=Date.now();for(const [key,entry] of geoAttempts)if(entry.until<now)geoAttempts.delete(key);
  const key=req.ip||'unknown';let entry=geoAttempts.get(key);
  if(!entry){if(geoAttempts.size>=10000){res.status(429).json({error:'Servicio ocupado.'});return;}entry={count:0,until:now+60000};geoAttempts.set(key,entry);}
  if(++entry.count>60){res.status(429).json({error:'Espera un minuto antes de repetir las consultas del mapa.'});return;}next();
 });
 // Límite de intentos local de esta instancia; Supabase también aplica sus límites.
 const attempts=new Map<string,{count:number;until:number}>();
 app.use('/api/auth',(req:Request,res:Response,next:NextFunction)=>{if(req.method!=='POST')return next();const key=req.ip||'unknown',now=Date.now();for(const [k,v] of attempts)if(v.until<now)attempts.delete(k);let record=attempts.get(key);if(!record){if(attempts.size>=10000){res.status(429).json({error:'Espera antes de repetir.'});return;}record={count:0,until:now+600000};attempts.set(key,record);}if(++record.count>30){res.status(429).json({error:'Demasiados intentos. Espera unos minutos.'});return;}next();});
 app.use((error:unknown,_req:Request,res:Response,next:NextFunction)=>{
  const parserError=error as {type?:string};
  if(parserError.type==='entity.too.large'){res.status(413).json({error:'Cuerpo demasiado grande'});return;}
  if(parserError.type==='entity.parse.failed'){res.status(400).json({error:'JSON inválido'});return;}
  next(error);
 });
 app.use(express.static(config.frontendDirectory,{setHeaders:res=>res.setHeader('X-Content-Type-Options','nosniff')}));
 app.useGlobalFilters(new HttpErrorFilter());
 app.enableShutdownHooks();
 await app.init();
 return app;
}
