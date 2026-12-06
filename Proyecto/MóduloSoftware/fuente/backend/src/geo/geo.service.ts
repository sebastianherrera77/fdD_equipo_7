import {BadRequestException,HttpException,Inject,Injectable,ServiceUnavailableException} from '@nestjs/common';
import {fromUrl,type GeoTIFFImage} from 'geotiff';
import {PNG} from 'pngjs';
import {soilClasses,soilDepths,soilSource,validCoordinates,type SoilContext} from '../../../shared/geo.js';
import {SUPABASE_HTTP} from '../supabase/supabase.service.js';

export const SOIL_RASTER=Symbol('SOIL_RASTER');
export interface RasterReader {read(depth:number,bounds:[number,number,number,number],size?:number):Promise<{values:ArrayLike<number>;width:number;height:number;pixelBounds:[number,number,number,number]}>;}
export class OpenLandMapRaster implements RasterReader {
 private readonly images=new Map<number,Promise<GeoTIFFImage>>();
 private async image(depth:number){
  let image=this.images.get(depth);
  if(!image){const url=`https://s3.openlandmap.org/arco/texture.class_usda.tt_m_250m_b${depth}cm_19500101_20171231_go_epsg.4326_v0.2.tif`;
   const options={allowFullFile:false,blockSize:65536,cacheSize:32};
   image=fromUrl(url,options,AbortSignal.timeout(20000)).then(t=>t.getImage()).then(i=>{if(i.getGeoKeys()?.GeographicTypeGeoKey!==4326)throw Error('Unsupported raster CRS');return i;});
   this.images.set(depth,image);image.catch(()=>this.images.delete(depth));
  }
  return image;
 }
 async read(depth:number,[west,south,east,north]:[number,number,number,number],size=1){
  const image=await this.image(depth),[ox,oy]=image.getOrigin(),[rx,ry]=image.getResolution();
  const x0=Math.floor((west-ox)/rx),y0=Math.floor((north-oy)/ry);
  const x1=size===1?x0+1:Math.ceil((east-ox)/rx),y1=size===1?y0+1:Math.ceil((south-oy)/ry);
  if(x0<0||y0<0||x1>image.getWidth()||y1>image.getHeight()||(x1-x0)*(y1-y0)>1_000_000)throw new BadRequestException('Acerca el mapa para consultar una zona menor.');
  const width=size===1?1:Math.min(size,x1-x0),height=size===1?1:Math.min(size,y1-y0);
  const values=await image.readRasters({window:[x0,y0,x1,y1],samples:[0],width,height,interleave:true,resampleMethod:'nearest',signal:AbortSignal.timeout(20000)});
  return {values:values as unknown as ArrayLike<number>,width,height,pixelBounds:[ox+x0*rx,oy+y1*ry,ox+x1*rx,oy+y0*ry] as [number,number,number,number]};
 }
}

@Injectable()
export class GeoService {
 private readonly searchCache=new Map<string,{expires:number;value:unknown}>();
 private readonly pointCache=new Map<string,{expires:number;value:SoilContext}>();
 private readonly overlayCache=new Map<string,{expires:number;value:{png:Buffer;bounds:[number,number,number,number]}}>();
 private searchAfter=0;private activeRasters=0;
 constructor(@Inject(SUPABASE_HTTP) private readonly http:typeof fetch,@Inject(SOIL_RASTER) private readonly raster:RasterReader){}
 private cached<T>(cache:Map<string,{expires:number;value:T}>,key:string){const found=cache.get(key);if(found&&found.expires>Date.now())return found.value;if(found)cache.delete(key);}
 private save<T>(cache:Map<string,{expires:number;value:T}>,key:string,value:T,ttl:number,max=200){if(cache.size>=max)cache.delete(cache.keys().next().value!);cache.set(key,{value,expires:Date.now()+ttl});return value;}
 private number(raw:unknown){if(typeof raw!=='string'||!raw.trim()||!Number.isFinite(Number(raw)))throw new BadRequestException('Coordenadas numéricas obligatorias.');return Number(raw);}
 depth(raw:unknown){const depth=raw===undefined?10:this.number(raw);if(!soilDepths.includes(depth))throw new BadRequestException('Profundidad no disponible.');return depth;}
 coordinates(latRaw:unknown,lonRaw:unknown){const lat=this.number(latRaw),lon=this.number(lonRaw);if(!validCoordinates(lat,lon)||lat< -18.5||lat>0.2||lon< -81.5||lon> -68.5)throw new BadRequestException('Selecciona un punto dentro del área de trabajo de Perú.');return {lat,lon};}
 async places(raw:unknown){
  if(typeof raw!=='string'||raw.trim().length<3||raw.length>120)throw new BadRequestException('Escribe entre 3 y 120 caracteres.');
  const q=raw.trim(),key=q.normalize('NFKC').toLocaleLowerCase('es');const cached=this.cached(this.searchCache,key);if(cached)return cached;
  if(Date.now()<this.searchAfter)throw new HttpException('Espera un segundo antes de repetir la búsqueda.',429);this.searchAfter=Date.now()+1000;
  try{
   const url=new URL('https://photon.komoot.io/api/');url.search=new URLSearchParams({q,limit:'8',bbox:'-81.5,-18.5,-68.5,0.2'}).toString();
   const response=await this.http(url,{headers:{Accept:'application/json','User-Agent':'AllpaTech/2.0'},signal:AbortSignal.timeout(8000)});
   if(!response.ok)throw Error('Geocoder unavailable');
   const data=await response.json() as {features?:Array<{geometry?:{coordinates?:number[]};properties?:Record<string,unknown>}>};
   const results=(data.features||[]).flatMap(f=>{const p=f.properties||{},c=f.geometry?.coordinates;if(!c||!validCoordinates(c[1],c[0])||String(p.countrycode).toUpperCase()!=='PE')return [];return [{id:`${p.osm_type}:${p.osm_id}`,label:[...new Set([p.name,p.city,p.county,p.state,p.country].filter(x=>typeof x==='string'))].join(', '),lat:c[1],lon:c[0],type:String(p.type||'place')}];}).slice(0,5);
   return this.save(this.searchCache,key,{results,provider:'Photon / OpenStreetMap',attribution:'© OpenStreetMap contributors'},86400000);
  }catch{throw new ServiceUnavailableException('El buscador no está disponible. Puedes seleccionar directamente en el mapa.');}
 }
 private async limited<T>(job:()=>Promise<T>){if(this.activeRasters>=2)throw new HttpException('La consulta de suelo está ocupada. Inténtalo en unos segundos.',429);this.activeRasters++;try{return await job();}catch(error){if(error instanceof HttpException)throw error;throw new ServiceUnavailableException('No se pudo consultar OpenLandMap. No se asignó una textura por defecto.');}finally{this.activeRasters--;}}
 async soil(latRaw:unknown,lonRaw:unknown,depthRaw:unknown){
  const {lat,lon}=this.coordinates(latRaw,lonRaw),depthCm=this.depth(depthRaw),key=`${lat.toFixed(6)}:${lon.toFixed(6)}:${depthCm}`;
  const cached=this.cached(this.pointCache,key);if(cached)return cached;
  return this.limited(async()=>{const result=await this.raster.read(depthCm,[lon,lat,lon,lat]);const texture=soilClasses.find(c=>c.code===Number(result.values[0]))||null;
   return this.save(this.pointCache,key,{kind:'map-estimate',status:texture?'estimated':'no-data',lat,lon,depthCm,texture,source:soilSource,queriedAt:new Date().toISOString(),pixelBounds:result.pixelBounds} satisfies SoilContext,86400000);
  });
 }
 async overlay(raw:Record<string,unknown>){
  const west=this.number(raw.west),south=this.number(raw.south),east=this.number(raw.east),north=this.number(raw.north),depth=this.depth(raw.depth);
  this.coordinates(String(south),String(west));this.coordinates(String(north),String(east));
  if(west>=east||south>=north||east-west>1.5||north-south>1.5)throw new BadRequestException('Acerca el mapa para visualizar la textura.');
  const key=[west,south,east,north,depth].join(':');const cached=this.cached(this.overlayCache,key);if(cached)return cached;
  return this.limited(async()=>{const size=256,result=await this.raster.read(depth,[west,south,east,north],size);
   const png=new PNG({width:result.width,height:result.height});
   for(let n=0;n<result.values.length;n++){const entry=soilClasses.find(c=>c.code===Number(result.values[n]));if(!entry)continue;const hex=entry.color.slice(1);png.data[n*4]=parseInt(hex.slice(0,2),16);png.data[n*4+1]=parseInt(hex.slice(2,4),16);png.data[n*4+2]=parseInt(hex.slice(4,6),16);png.data[n*4+3]=180;}
   // Bounds are pixel-aligned in the raster; return them separately in the point API.
   return this.save(this.overlayCache,key,{png:PNG.sync.write(png),bounds:result.pixelBounds},3600000,24);
  });
 }
}
