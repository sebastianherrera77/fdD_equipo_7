import {limits} from './domain.js';
export function validTelemetry(r){
 return Boolean(r&&typeof r==='object'&&r.quality&&typeof r.quality==='object'&&!Array.isArray(r.quality)&&Object.entries(limits).every(([k,[a,b]])=>{
  if(r[k]===null)return true;
  const q=r.quality[k];
  const calibrated=q?.calibrated===true&&q?.estimated!==true;
  const estimated=q?.calibrated===false&&q?.estimated===true&&({ph:'manual_unverified',moisture:'relative_adc',ec:'solution_tds_estimate'})[k]===q?.method&&k!=='temperature';
  return typeof r[k]==='number'&&Number.isFinite(r[k])&&r[k]>=a&&r[k]<=b&&(calibrated||estimated);
 }));
}
export function readingUnit(r,key){return key==='moisture'?(r?.quality?.moisture?.method==='relative_adc'?'% rel.':'%CC'):key==='temperature'?'°C':key==='ph'?'pH':'mS/cm';}
export function readingState(r,key){return !Number.isFinite(r?.[key])?'Sin lectura':r.quality?.[key]?.estimated===true?'Estimado':key==='temperature'?'Lectura directa':'Calibrado';}
