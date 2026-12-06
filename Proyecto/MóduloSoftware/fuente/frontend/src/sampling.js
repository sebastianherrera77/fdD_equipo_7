import {escape as esc,icon,iconsRefresh,date,time,value} from './ui.js';
import {readingUnit,readingState} from '../../shared/telemetry.js';

const stageNames={soil:'Suelo antes del agua',capture_soil:'Capturando suelo',solution:'Solución acuosa',capture_solution:'Capturando solución',finalized:'Muestra finalizada',cancelled:'Muestra cancelada'};
const sensorInfo={moisture:{key:'moisture',decimals:1},temperature:{key:'temperature',decimals:1},ph:{key:'ph',decimals:2},ec:{key:'ec',decimals:3}};
const isSession=s=>s&&typeof s.id==='string'&&typeof s.device_id==='string'&&Object.hasOwn(stageNames,s.stage);
const capturedTime=t=>t?`${date(t)} · ${time(t)}`:'—';

export function samplingView(){return `<section class="panel panel-pad sampling-panel" id="sampling-workflow" aria-label="Captura de muestra por etapas"><div class="sampling-loading" role="status">Cargando muestra…</div></section>`;}

export function mountSampling({getContext,getLiveReading,notify,onFinalized,onAuthUnavailable,readOnly=false,fetchImpl=fetch}){
 const root=document.querySelector('#sampling-workflow');if(!root)return ()=>{};
 const events=new AbortController();
 let disposed=false,devices=[],session=null,latestFinalized=null,selectedDevice='',loading=true,busy=false,error='',timer,activeRequest=null,requestEpoch=0,lastSignature='',captureRetry=null,startUnknown=false,firstResponse=true;
 const observedFinalized=new Set();
 const writeControl=disabled=>`${readOnly?'title="Solo lectura" ':''}${readOnly||disabled?'disabled':''}`;
 const live=()=>{const r=getLiveReading?.();return r?.device_id===selectedDevice?r:null;};
 const recent=()=>{const r=live();return Boolean(r&&Number.isFinite(Date.parse(r.timestamp))&&Date.now()-Date.parse(r.timestamp)<25000);};
 const active=()=>session&&!['finalized','cancelled'].includes(session.stage);
 const expired=()=>Boolean(session?.stage?.startsWith('capture_')&&session.command_expires_at&&Date.now()>=Date.parse(session.command_expires_at));
 const windowSnapshot=stage=>{
  if(stage==='soil')return session?.soil_snapshot||null;
  return session?.solution_snapshot||null;
 };
 const metric=(label,key,source)=>`<div class="sampling-value"><span>${label}</span><strong>${value(source,sensorInfo[key])}<small>${esc(key==='ec'?'dS/m':readingUnit(source,key))}</small></strong><small>${esc(readingState(source,key))}</small></div>`;
 function stageCard(stage){
  const soil=stage==='soil',snapshot=windowSnapshot(stage),saved=Boolean(snapshot),r=snapshot||live();
  const current=soil?['soil','capture_soil'].includes(session?.stage):['solution','capture_solution'].includes(session?.stage);
  const timestamp=soil?(session?.soil_captured_at||snapshot?.captured_at):(session?.solution_captured_at||snapshot?.captured_at);
  const displaySource=saved?r:current?r:null;
  const temperature=Number.isFinite(snapshot?.solution_temperature_c)?snapshot.solution_temperature_c:session?.solution_temperature_c;
  return `<article class="sampling-stage ${saved?'is-saved':current?'is-current':''}"><div class="sampling-stage-heading"><span class="sampling-step-number">${soil?'1':'2'}</span><div><h3>${soil?'Suelo antes del agua':'Solución acuosa'}</h3><p>${saved?`Guardado · ${capturedTime(timestamp)}`:current?'Lecturas en vivo':'Pendiente'}</p></div>${saved?icon('check'):''}</div><div class="sampling-values">${soil?metric('Humedad','moisture',displaySource)+metric('Temperatura del suelo','temperature',displaySource):metric('pH','ph',displaySource)+metric('Conductividad','ec',displaySource)}</div>${saved?`<div class="sampling-stage-foot">${soil?'Estos valores quedan conservados para esta muestra.':`Temperatura de la solución: ${Number.isFinite(temperature)?temperature.toFixed(1)+' °C':'—'}`}</div>`:''}</article>`;
 }
 function finalSummary(record){
  const r=record?.final_reading;if(!r)return '';
  return `<details class="sampling-last"><summary>Última muestra finalizada · ${capturedTime(record.completed_at||record.solution_captured_at||r.timestamp)}</summary><div class="sampling-final-values">${metric('Humedad del suelo','moisture',r)}${metric('Temperatura del suelo','temperature',r)}${metric('pH de solución','ph',r)}${metric('CE de solución','ec',r)}</div></details>`;
 }
 function message(){
  if(!session||session.stage==='cancelled')return 'Inicia una muestra con el suelo antes de añadir agua.';
  if(session.stage==='soil')return 'Coloca las sondas de humedad y temperatura en el suelo original. Guarda la lectura antes de abrir el cañito.';
  if(session.stage==='capture_soil')return expired()?'La captura no fue confirmada a tiempo. Comprueba que el dispositivo esté conectado y reintenta.':'Esperando la captura del ESP32. Todavía no añadas agua.';
  if(session.stage==='solution')return 'Suelo guardado. Ya puedes añadir agua destilada y esperar a que pH y CE se estabilicen. La sonda térmica debe medir la misma solución para compensar la CE.';
  if(session.stage==='capture_solution')return expired()?'La captura no fue confirmada a tiempo. Reintenta cuando el dispositivo esté conectado.':'Esperando que el ESP32 guarde pH y CE de esta solución.';
  return 'Muestra completa: suelo y solución conservados en un mismo registro.';
 }
 function render(force=false){
  if(disposed)return;
  const signature=JSON.stringify([devices,session,latestFinalized,selectedDevice,loading,busy,error,expired(),recent(),captureRetry,startUnknown,live()]);
  if(!force&&signature===lastSignature)return;
  if(!force&&root.contains(document.activeElement)&&document.activeElement?.matches('[data-sampling-device]'))return;
  lastSignature=signature;
  const current=active(),waiting=session?.stage?.startsWith('capture_')&&!expired();
  const canCapture=!busy&&recent()&&!startUnknown&&!captureRetry;
  const label=session?stageNames[session.stage]:'Nueva muestra';
  root.innerHTML=`<div class="sampling-heading"><div><span class="eyebrow">MUESTRA POR ETAPAS</span><h2>Suelo y solución</h2></div><span class="sampling-state ${waiting?'is-waiting':''}">${esc(label)}</span></div><div class="sampling-toolbar"><label class="field">Dispositivo<select data-sampling-device ${writeControl(busy||current||startUnknown)}>${devices.length?devices.map(d=>`<option value="${esc(d.id)}" ${selectedDevice===d.id?'selected':''}>${esc(d.label||d.serial_number||'ESP32')}</option>`).join(''):'<option value="">Sin dispositivo asignado</option>'}</select></label><span class="sampling-live ${recent()?'is-online':''}">${recent()?'Lecturas recientes':'Sin lecturas recientes del dispositivo'}</span></div>${loading?'<p class="muted" role="status">Consultando la muestra…</p>':''}${error?`<p class="request-error" role="alert">${esc(error)}</p>`:''}${session?.last_error?`<p class="request-error" role="status">${esc(session.last_error)}</p>`:''}<p class="sampling-instruction" aria-live="polite">${esc(message())}</p>${session?`<p class="sampling-reference">Muestra ${esc(session.id.slice(0,8))} · ${esc(session.context?.parcel||session.context?.geoSelection?.label||'Ubicación registrada al iniciar')}</p>`:''}${current||session?.stage==='finalized'?`<div class="sampling-stages">${stageCard('soil')}${stageCard('solution')}</div>`:''}<div class="sampling-actions">${!current?`<button type="button" class="primary" data-sampling-action="start" ${writeControl(busy||loading||!selectedDevice||startUnknown)}>${icon('plus')}Nueva muestra</button>`:''}${session?.stage==='soil'||session?.stage==='capture_soil'&&expired()?`<button type="button" class="primary" data-sampling-action="capture_soil" ${writeControl(!canCapture)}>${icon('check')}${expired()?'Reintentar captura de suelo':'Guardar suelo y continuar'}</button>`:''}${session?.stage==='solution'||session?.stage==='capture_solution'&&expired()?`<button type="button" class="primary" data-sampling-action="capture_solution" ${writeControl(!canCapture)}>${icon('check-check')}${expired()?'Reintentar captura de solución':'Guardar solución y analizar'}</button>`:''}${waiting?'<button type="button" disabled>Esperando confirmación del ESP32…</button>':''}${captureRetry?`<button type="button" data-sampling-action="retry-command" ${writeControl(busy)}>Reintentar solicitud</button>`:''}${startUnknown?`<button type="button" data-sampling-action="refresh" ${busy?'disabled':''}>Comprobar creación de muestra</button>`:''}${current?`<button type="button" data-sampling-action="cancel" ${writeControl(busy)}>Cancelar muestra</button>`:''}${session?.stage==='finalized'?`<a class="text-link" href="#diagnosis">Ver análisis ${icon('arrow-right')}</a>`:''}<button type="button" data-sampling-action="refresh" ${busy?'disabled':''} aria-label="Actualizar estado de muestra">${icon('refresh-cw')}Actualizar estado</button></div>${latestFinalized&&latestFinalized.id!==session?.id?finalSummary(latestFinalized):''}`;
  iconsRefresh();
 }
 async function api(path,body){
  const controller=new AbortController();activeRequest=controller;
  const timeout=setTimeout(()=>controller.abort(),12000);
  try{
   const response=await fetchImpl(path,{method:body===undefined?'GET':'POST',headers:body===undefined?{}:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',signal:controller.signal});
   let data;try{data=await response.json();}catch{throw Error('La respuesta del servidor quedó incompleta. Actualiza el estado antes de continuar.');}
   if(!response.ok){const failure=Error(typeof data.error==='string'?data.error:'No se pudo actualizar la muestra.');failure.status=response.status;throw failure;}
   return data;
  }finally{clearTimeout(timeout);if(activeRequest===controller)activeRequest=null;}
 }
 function acceptSession(next){
  session=isSession(next)?next:null;
  if(captureRetry&&(!session||session.id!==captureRetry.session_id||session.stage!==captureRetry.sourceStage||session.command_id===captureRetry.command_id)){captureRetry=null;}
  if(session?.stage==='finalized'&&!observedFinalized.has(session.id)){
   observedFinalized.add(session.id);
   if(!firstResponse){notify?.('Muestra finalizada.');onFinalized?.(session);}
  }
 }
 function schedule(){clearTimeout(timer);if(!disposed&&!document.hidden)timer=setTimeout(refresh,active()?1500:4000);}
 async function refresh(){
  if(disposed||busy)return;
  clearTimeout(timer);const epoch=++requestEpoch;activeRequest?.abort();
  try{
   const data=await api('/api/sampling'+(selectedDevice?'?device_id='+encodeURIComponent(selectedDevice):''));
   if(disposed||epoch!==requestEpoch)return;
   if(!Array.isArray(data.devices))throw Error('No se pudo leer la lista de dispositivos.');
   devices=data.devices.filter(d=>d&&typeof d.id==='string');
   if(!selectedDevice||!devices.some(d=>d.id===selectedDevice))selectedDevice=data.session?.device_id||data.latestFinalized?.device_id||devices[0]?.id||'';
   latestFinalized=isSession(data.latestFinalized)?data.latestFinalized:null;
   if(firstResponse&&latestFinalized)observedFinalized.add(latestFinalized.id);
   acceptSession(data.session);startUnknown=false;error='';firstResponse=false;
  }catch(failure){
   if(disposed||epoch!==requestEpoch)return;
   if(!readOnly&&[401,403].includes(failure.status)){onAuthUnavailable?.();return;}
   error=failure.name==='AbortError'?'La consulta tardó demasiado. Actualiza el estado.':failure.message;
  }finally{if(!disposed&&epoch===requestEpoch){loading=false;render();schedule();}}
 }
 async function mutate(action){
  if(readOnly||busy||disposed)return;
  clearTimeout(timer);requestEpoch++;activeRequest?.abort();
  const command=action==='retry-command'?captureRetry:action==='start'?null:{session_id:session?.id,action:action==='cancel'?'cancel':action,command_id:crypto.randomUUID(),sourceStage:session?.stage};
  if(action!=='start'&&!command?.session_id)return;
  busy=true;error='';render(true);
  try{
   if(action==='start'){
    const data=await api('/api/sampling/start',{device_id:selectedDevice,context:getContext()});
    if(disposed)return;
    if(!isSession(data.session))throw Error('No se confirmó la creación de la muestra.');
    acceptSession(data.session);startUnknown=false;
   }else{
    const data=await api(`/api/sampling/${encodeURIComponent(command.session_id)}/action`,{action:command.action,command_id:command.command_id});
    if(disposed)return;
    if(!isSession(data.session))throw Error('No se confirmó la solicitud de captura.');
    captureRetry=null;acceptSession(data.session);
   }
  }catch(failure){
   if(disposed)return;
   if(!readOnly&&[401,403].includes(failure.status)){onAuthUnavailable?.();return;}
   const uncertain=!failure.status||failure.status>=500;
   if(action==='start'&&uncertain)startUnknown=true;
   else if(command&&uncertain)captureRetry=command;
   error=uncertain?'No se confirmó la solicitud. Comprueba el estado antes de continuar.':failure.message;
  }finally{if(!disposed){busy=false;render(true);schedule();}}
 }
 root.addEventListener('click',event=>{const button=event.target.closest('[data-sampling-action]');if(!button||button.disabled)return;const action=button.dataset.samplingAction;if(action==='refresh')refresh();else mutate(action);},{signal:events.signal});
 root.addEventListener('change',event=>{if(readOnly||!event.target.matches('[data-sampling-device]'))return;selectedDevice=event.target.value;session=null;latestFinalized=null;captureRetry=null;error='';loading=true;render(true);refresh();},{signal:events.signal});
 root.addEventListener('focusout',()=>{if(!disposed)queueMicrotask(()=>render());},{signal:events.signal});
 document.addEventListener('visibilitychange',()=>{clearTimeout(timer);if(!document.hidden)refresh();},{signal:events.signal});
 render();refresh();
 return ()=>{disposed=true;requestEpoch++;events.abort();activeRequest?.abort();clearTimeout(timer);session=null;latestFinalized=null;captureRetry=null;devices=[];};
}
