import {effectiveTexture,soilClasses} from './geo.js';
const usda=['Clay','Silty Clay','Sandy Clay','Clay Loam','Silty Clay Loam','Sandy Clay Loam','Loam','Silty Loam','Sandy Loam','Silt','Loamy Sand','Sand'];
export function textureClass(context={}){
 const t=effectiveTexture(context).value;
 return usda.includes(t)?t:usda[soilClasses.findIndex(c=>c.name===t)]||'';
}
export function assessConfiguredCrop(reading,crop,context={}){
 const checks=[];
 const add=(key,value,range,allowed,reason,estimated=false)=>{
  const available=Number.isFinite(value)&&allowed;
  const inside=available&&(range[0]===null||value>=range[0])&&(range[1]===null||value<=range[1]);
  checks.push({key,value:Number.isFinite(value)?value:null,range,estimated:available&&estimated,status:!available?'missing':inside?(estimated?'match_estimated':'match'):(estimated?'outside_estimated':'outside'),reason:!Number.isFinite(value)?'No hay una lectura utilizable de este parámetro en la muestra.':available?'':reason});
 };
 const q=reading?.quality||{};
 const estimatedPH=q.ph?.calibrated===false&&q.ph?.estimated===true&&q.ph?.method==='manual_unverified';
 add('ph',reading?.ph,crop.ph,(q.ph?.calibrated===true||estimatedPH)&&q.ph?.medium==='soil_extract','Falta lectura de pH de la muestra.',estimatedPH);
 add('moisture',reading?.moisture,crop.soilMoistureCC,q.moisture?.calibrated===true&&q.moisture?.method==='percent_field_capacity','Lectura en % relativo; referencia en %CC.');
 // DS18B20 measures soil temperature. The workbook references ambient crop temperatures.
 add('temperature',reading?.temperature,crop.temperature,q.temperature?.calibrated===true&&q.temperature?.medium==='air','Lectura de suelo; referencia ambiental.');
 const method=crop.ecMethod;
 const estimatedEC=q.ec?.calibrated===false&&q.ec?.estimated===true;
 add('ec',reading?.ec,[null,crop.ecMax],(q.ec?.calibrated===true||estimatedEC)&&method!=='not_reported'&&q.ec?.method===method,'Método de referencia diferente o no especificado.',estimatedEC);
 const ec=checks.at(-1);if(['match','match_estimated'].includes(ec.status)&&crop.ecOperator==='<'&&ec.value===crop.ecMax)ec.status=ec.estimated?'outside_estimated':'outside';
 ec.operator=crop.ecOperator;
 const texture=textureClass(context);
 checks.push({key:'texture',value:texture||null,status:!texture?'missing':crop.textures.includes(texture)?'match':'outside',reason:texture?'':'Selecciona y guarda la ubicación de la muestra.'});
 const matched=checks.filter(c=>c.status==='match').length,missing=checks.filter(c=>c.status==='missing').length;
 const estimatedMatched=checks.filter(c=>c.status==='match_estimated').length,estimatedEvaluated=checks.filter(c=>c.estimated).length;
 const status=checks.some(c=>c.status==='outside')?'limitations':checks.some(c=>c.status==='outside_estimated')?'preliminary-limitations':estimatedEvaluated?'preliminary':missing?'incomplete':'compatible';
 return {id:crop.id,name:crop.name,scientificName:crop.scientificName,zone:crop.zone,checks,matched,estimatedMatched,estimatedEvaluated,evaluated:checks.length-missing,verifiedEvaluated:checks.length-missing-estimatedEvaluated,total:checks.length,status,criteriaOrigin:crop.origin};
}
export function assessCatalog(reading,crops,context={}){
 const rank={'compatible':0,'preliminary':1,'incomplete':2,'preliminary-limitations':3,'limitations':4};
 return crops.map(c=>assessConfiguredCrop(reading,c,context)).sort((a,b)=>rank[a.status]-rank[b.status]||b.matched-a.matched||b.estimatedMatched-a.estimatedMatched||a.id-b.id);
}
// Arithmetic comparison only. Never certifies calibration or agronomic suitability.
export function assessNumericCatalog(reading,crops,context={}){
 const texture=textureClass(context);
 return crops.map(crop=>{
  const ranges={ph:crop.ph,moisture:crop.soilMoistureCC,temperature:crop.temperature,ec:[null,crop.ecMax]};
  const checks=Object.entries(ranges).map(([key,range])=>{
   const raw=reading?.[key],value=Number.isFinite(raw)?raw:null;
   const validRange=Array.isArray(range)&&range.length===2&&range.some(Number.isFinite);
   let inside=value!==null&&validRange&&(range[0]===null||value>=range[0])&&(range[1]===null||value<=range[1]);
   if(key==='ec'&&crop.ecOperator==='<'&&value===range[1])inside=false;
   return {key,value,range,operator:key==='ec'?crop.ecOperator:undefined,estimated:false,status:value===null||!validRange?'missing':inside?'match':'outside',reason:value===null?'Sin lectura en esta muestra.':'',comparisonBasis:'numeric_only'};
  });
  checks.push({key:'texture',value:texture||null,range:crop.textures,status:!texture?'missing':crop.textures.includes(texture)?'match':'outside',reason:texture?'':'Sin ubicación guardada.',comparisonBasis:'texture_reference'});
  const matched=checks.filter(c=>c.status==='match').length,evaluated=checks.filter(c=>c.status!=='missing').length;
  const status=matched===5?'numeric-match':checks.some(c=>c.status==='outside')?'numeric-outside':'numeric-incomplete';
  return {id:crop.id,name:crop.name,scientificName:crop.scientificName,checks,matched,evaluated,total:5,estimatedMatched:0,estimatedEvaluated:0,verifiedEvaluated:0,status,criteriaOrigin:crop.origin,comparisonBasis:'numeric_only'};
 }).sort((a,b)=>b.matched-a.matched||b.evaluated-a.evaluated||a.id-b.id);
}
