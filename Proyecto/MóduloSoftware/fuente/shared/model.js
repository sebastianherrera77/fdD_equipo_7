import {limits,validateReading,validateDatabase} from './domain.js';
import {effectiveTexture} from './geo.js';
export const sensors=[
 {key:'moisture',name:'Humedad del suelo',short:'Humedad',unit:'%CC',color:'#4a9cea',icon:'droplets',decimals:1,scale:[0,100]},
 {key:'temperature',name:'Temperatura de la sonda',short:'Temperatura',unit:'°C',color:'#e6a35c',icon:'thermometer',decimals:1,scale:[0,50]},
 {key:'ph',name:'Potencial de hidrógeno',short:'pH del suelo',unit:'pH',color:'#b09be6',icon:'flask-conical',decimals:2,scale:[0,14]},
 {key:'ec',name:'Conductividad eléctrica',short:'Conductividad',unit:'mS/cm',color:'#53bda5',icon:'zap',decimals:2,scale:[0,5]}
];
export const defaultSettings={theme:'light',interval:3,thresholds:{},ecMethod:'',moistureMethod:''};
export function validateCropCatalog(db){
 if(!db||db.version!==2||!Array.isArray(db.crops))return false;
 const ids=new Set();
 return db.crops.every(c=>{
  if(!c||typeof c.id!=='string'||!c.id.trim()||ids.has(c.id)||typeof c.name!=='string'||!c.name.trim()||typeof c.source!=='string'||!c.source.trim()||typeof c.ecMethod!=='string'||!c.ecMethod.trim()||!c.ranges)return false;
  ids.add(c.id);
  if(!['ph','ec'].every(k=>validRange(c.ranges[k],limits[k])))return false;
  if(!Object.keys(c.ranges).every(k=>k in limits&&validRange(c.ranges[k],limits[k])))return false;
  if(c.textures!==undefined&&(!Array.isArray(c.textures)||!c.textures.every(t=>typeof t==='string')))return false;
  if(c.recommendations!==undefined&&(!Array.isArray(c.recommendations)||!c.recommendations.every(t=>typeof t==='string')))return false;
  return true;
 });
}
export function validRange(r,limit){return Array.isArray(r)&&r.length===2&&r.every(Number.isFinite)&&r[0]<=r[1]&&r[0]>=limit[0]&&r[1]<=limit[1];}
export function parseCatalog(db){if(validateCropCatalog(db))return {kind:'crops',data:db};if(validateDatabase(db))return {kind:'legacy',data:db};throw Error('Base no válida. Revisa la versión, fuentes, métodos y rangos de la plantilla.');}
export function assessCrop(reading,crop,context={}){
 const checks=Object.entries(crop.ranges).map(([key,range])=>{
  if(key==='ec'&&(!context.ecMethod||context.ecMethod!==crop.ecMethod))return {key,range,status:'missing',reason:'El método de CE no está confirmado o no coincide con la referencia.'};
  if(key==='moisture'&&!context.moistureMethod)return {key,range,status:'missing',reason:'Falta documentar la calibración de humedad.'};
  if(!validateReading(reading))return {key,range,status:'missing',reason:'Sin lectura válida.'};
  const value=reading[key];return {key,range,value,status:value>=range[0]&&value<=range[1]?'match':'outside'};
 });
 if(crop.textures?.length){const texture=effectiveTexture(context);checks.push({key:'texture',origin:texture.origin,status:!texture.value?'missing':crop.textures.includes(texture.value)?'match':'outside',reason:texture.value||'Textura de referencia no ingresada.'});}
 const missing=checks.some(c=>c.status==='missing'),outside=checks.some(c=>c.status==='outside');
 return {checks,status:outside?'limitations':missing?'incomplete':'compatible'};
}
export function alertsFor(reading,thresholds){if(!reading)return [];return sensors.flatMap(s=>{const r=thresholds[s.key];return r&&(reading[s.key]<r[0]||reading[s.key]>r[1])?[{...s,value:reading[s.key],range:r}]:[];});}
export function filterReadings(rows,{hours=24,from='',to='',source='all',now=Date.now()}={}){
 const start=from?new Date(from).getTime():hours==='all'?0:now-Number(hours)*3600000;
 const end=to?new Date(to).getTime():Infinity;
 return rows.filter(r=>{const t=Date.parse(r.timestamp);return Number.isFinite(t)&&t>=start&&t<=end&&(source==='all'||r.source===source);}).sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp));
}
export function connectionState(reading,mode,now=Date.now(),interval=3){
 if(mode==='demo')return {label:'Demostración',tone:'demo',detail:'Lecturas sintéticas · ESP32 no conectado'};
 if(!reading)return {label:'Sin conexión',tone:'offline',detail:'Esperando una lectura válida del servidor'};
 const stale=now-Date.parse(reading.timestamp)>Math.max(15000,interval*3000);
 return {label:stale?'Datos desactualizados':'Datos recibidos',tone:stale?'warning':'online',detail:stale?'No llegan lecturas recientes':'Último envío recibido por el servidor; no verifica la salud de cada sensor'};
}
export function createDemoRows(count=48,now=Date.now()){
 return Array.from({length:count},(_,i)=>({timestamp:new Date(now-(count-1-i)*300000).toISOString(),source:'demo',ph:6.64+Math.sin(i*.43)*.12,moisture:42+Math.sin(i*.21)*4+Math.cos(i*.8)*.8,temperature:23.5+Math.sin(i*.12)*1.8,ec:1.18+Math.cos(i*.2)*.08}));
}
