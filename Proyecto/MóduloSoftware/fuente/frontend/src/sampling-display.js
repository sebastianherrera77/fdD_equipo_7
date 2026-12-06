import {validTelemetry} from '../../shared/telemetry.js';

const soilKeys=new Set(['moisture','temperature']);
const solutionStages=new Set(['solution','capture_solution']);
const soilTime=session=>session.soil_captured_at||session.soil_snapshot?.captured_at||null;
const solutionTime=session=>session.solution_captured_at||session.solution_snapshot?.captured_at||null;

// This changes only the displayed snapshot, never the incoming telemetry/history.
export function samplingDisplayReading(raw,session){
 if(session?.stage==='finalized')return validTelemetry(session.final_reading)?session.final_reading:null;
 if(!solutionStages.has(session?.stage)||!session.soil_snapshot)return raw;
 const frozen=session.soil_snapshot;
 const source=raw?.device_id===session.device_id?raw:{ph:null,moisture:null,temperature:null,ec:null,quality:{},device_id:session.device_id,timestamp:soilTime(session)};
 return {...source,moisture:frozen.moisture??null,temperature:frozen.temperature??null,quality:{...source.quality,moisture:frozen.quality?.moisture||{},temperature:frozen.quality?.temperature||{}}};
}

export function samplingDisplaySource(raw,session,key){
 if(session?.stage==='finalized')return {frozen:true,label:soilKeys.has(key)?'Suelo guardado · muestra finalizada':'Solución guardada · muestra finalizada',timestamp:soilKeys.has(key)?soilTime(session):solutionTime(session)};
 if(solutionStages.has(session?.stage)&&session.soil_snapshot&&soilKeys.has(key))return {frozen:true,label:'Suelo guardado',timestamp:soilTime(session)};
 return {frozen:false,label:'Telemetría en vivo',timestamp:raw?.timestamp||null};
}
