import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mountSampling} from './src/sampling.js';

const device={id:'11111111-1111-4111-8111-111111111111',label:'AllpaTech',serial_number:'ESP32'};
const sampleId='22222222-2222-4222-8222-222222222222';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const liveReading=()=>({device_id:device.id,ph:7.2,moisture:43,temperature:28,ec:.4,timestamp:new Date().toISOString(),quality:{ph:{estimated:true},moisture:{estimated:true,method:'relative_adc'},temperature:{calibrated:true},ec:{estimated:true}}});
function environment(t,remote){
 const saved={document:globalThis.document,fetch:globalThis.fetch};
 const handlers=new Map();
 const root={innerHTML:'',contains:()=>false,addEventListener:(type,fn)=>handlers.set(type,fn)};
 globalThis.document={hidden:false,activeElement:null,querySelector:()=>root,querySelectorAll:()=>[],addEventListener:()=>{}};
 globalThis.fetch=async(url,options={})=>{
  const result=await remote(String(url),options);
  return new Response(JSON.stringify(result),{headers:{'Content-Type':'application/json'}});
 };
 let dispose=()=>{};
 t.after(()=>{dispose();globalThis.document=saved.document;globalThis.fetch=saved.fetch;});
 return {root,mount:(onFinalized,options={})=>{dispose=mountSampling({getContext:()=>({parcel:'Parcela A'}),getLiveReading:liveReading,onFinalized,...options});},click:async action=>{handlers.get('click')({target:{closest:()=>({disabled:false,dataset:{samplingAction:action}})}});await tick();await tick();}};
}

test('UI waits for device ACK and preserves soil readings while liquid readings change',async t=>{
 let session={id:sampleId,device_id:device.id,stage:'soil',context:{parcel:'Parcela A'}},completed=0;
 const env=environment(t,async(url,options)=>{
  if(options.method==='POST'){
   const body=JSON.parse(options.body);
   session={...session,stage:body.action,command_id:body.command_id,command_expires_at:new Date(Date.now()+120000).toISOString()};
   return {session};
  }
  return {devices:[device],session,latestFinalized:session.stage==='finalized'?session:null};
 });
 env.mount(()=>completed++);await tick();await tick();
 await env.click('capture_soil');
 assert.match(env.root.innerHTML,/Esperando la captura del ESP32/);
 assert.doesNotMatch(env.root.innerHTML,/sampling-stage is-saved/);
 session={...session,stage:'solution',soil_captured_at:'2026-12-03T12:00:00Z',soil_snapshot:{moisture:40,temperature:22,quality:{moisture:{method:'relative_adc',estimated:true},temperature:{calibrated:true}}}};
 await env.click('refresh');
 assert.match(env.root.innerHTML,/Suelo guardado\. Ya puedes añadir agua/);
 assert.match(env.root.innerHTML,/22\.0/);assert.doesNotMatch(env.root.innerHTML,/28\.0/);
 await env.click('capture_solution');assert.match(env.root.innerHTML,/Esperando que el ESP32/);assert.equal(completed,0);
 session={...session,stage:'finalized',solution_captured_at:'2026-12-03T12:02:00Z',solution_temperature_c:28,solution_snapshot:{ph:7.2,ec:.4,solution_temperature_c:28,quality:{ph:{estimated:true},ec:{estimated:true}}},final_reading:{moisture:40,temperature:22,ph:7.2,ec:.4,quality:{}}};
 await env.click('refresh');assert.equal(completed,1);assert.match(env.root.innerHTML,/Muestra completa/);assert.match(env.root.innerHTML,/22\.0/);assert.match(env.root.innerHTML,/28\.0 °C/);
 await env.click('refresh');assert.equal(completed,1);
});

test('uncertain capture retry reuses the same command identifier instead of recapturing',async t=>{
 let session={id:sampleId,device_id:device.id,stage:'soil'},attempts=[];
 const env=environment(t,async(_url,options)=>{
  if(options.method==='POST'){
   const body=JSON.parse(options.body);attempts.push(body);
   if(attempts.length===1)throw new TypeError('network unavailable');
   session={...session,stage:body.action,command_id:body.command_id,command_expires_at:new Date(Date.now()+120000).toISOString()};return {session};
  }
  return {devices:[device],session,latestFinalized:null};
 });
 env.mount();await tick();await tick();await env.click('capture_soil');
 assert.match(env.root.innerHTML,/Reintentar solicitud/);
 await env.click('refresh');await env.click('retry-command');
 assert.equal(attempts.length,2);assert.equal(attempts[0].command_id,attempts[1].command_id);
 assert.match(env.root.innerHTML,/Esperando la captura/);
});

test('uncertain sample creation reconciles with the saved session before another start',async t=>{
 let session=null,starts=0;
 const env=environment(t,async(_url,options)=>{
  if(options.method==='POST'){
   starts++;session={id:sampleId,device_id:device.id,stage:'soil'};
   throw new TypeError('connection lost after commit');
  }
  return {devices:[device],session,latestFinalized:null};
 });
 env.mount();await tick();await tick();await env.click('start');
 assert.match(env.root.innerHTML,/Comprobar creación de muestra/);
 await env.click('refresh');assert.equal(starts,1);assert.match(env.root.innerHTML,/Guardar suelo y continuar/);
});

test('read-only acquisition keeps stage controls visible, blocks POSTs and refreshes through injected transport',async t=>{
 let requests=0,session={id:sampleId,device_id:device.id,stage:'soil'};
 const env=environment(t,async()=>{throw Error('Private transport must not be called');});
 const fetchImpl=async(_url,options={})=>{
  assert.equal(options.method,'GET');requests++;
  return new Response(JSON.stringify({devices:[device],session,latestFinalized:null}),{headers:{'Content-Type':'application/json'}});
 };
 env.mount(undefined,{readOnly:true,fetchImpl});await tick();await tick();
 assert.match(env.root.innerHTML,/data-sampling-action="capture_soil"[^>]*title="Solo lectura"[^>]*disabled/);
 assert.match(env.root.innerHTML,/data-sampling-action="cancel"[^>]*title="Solo lectura"[^>]*disabled/);
 const initial=requests;
 for(const action of ['start','capture_soil','capture_solution','cancel','retry-command'])await env.click(action);
 assert.equal(requests,initial);
 session={...session,stage:'solution',soil_captured_at:'2026-12-03T12:00:00Z',soil_snapshot:{moisture:40,temperature:22,quality:{moisture:{method:'relative_adc',estimated:true},temperature:{calibrated:true}}}};
 await env.click('refresh');assert.equal(requests,initial+1);
 assert.match(env.root.innerHTML,/22\.0/);
 assert.match(env.root.innerHTML,/data-sampling-action="capture_solution"[^>]*title="Solo lectura"[^>]*disabled/);
 assert.doesNotMatch(env.root.innerHTML,/data-sampling-action="refresh"[^>]*disabled/);
});
