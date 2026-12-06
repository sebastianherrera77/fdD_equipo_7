import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createApplication} from './backend/dist/application.js';

const device='11111111-1111-4111-8111-111111111111';
const sample='22222222-2222-4222-8222-222222222222';
const command='33333333-3333-4333-8333-333333333333';
const secondCommand='44444444-4444-4444-8444-444444444444';
const other='55555555-5555-4555-8555-555555555555';
const deviceToken='a'.repeat(64);
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});

test('sampling HTTP scopes ownership and separates requested capture from device acknowledgement',async t=>{
 let session=null,lastFinalized=null,approved=true,remoteCalls=0,lastPayload;
 const http=async(url,options)=>{
  remoteCalls++;const u=new URL(url),body=options.body?JSON.parse(options.body):undefined;
  if(u.pathname==='/rest/v1/rpc/device_sampling_state'||u.pathname==='/rest/v1/rpc/ack_sampling_capture'){
   assert.equal(options.headers.Authorization,undefined);assert.equal(body.p_token,deviceToken);
   if(u.pathname.endsWith('device_sampling_state'))return json(session?{session_id:session.id,stage:session.stage,command_id:session.command_id,action:session.action,soil_snapshot:session.soil_snapshot||null}:{session_id:null,stage:'idle',command_id:null,action:null});
   lastPayload=body.p_payload;
   if(lastPayload.session_id!==sample)return json({code:'42501',message:'secret private assignment'},403);
   if(lastPayload.command_id!==session.command_id)return json({code:'55000',message:'Capture command expired or not active'},400);
   if(lastPayload.action==='capture_soil')session={...session,stage:'solution',soil_snapshot:lastPayload.snapshot,soil_captured_at:new Date().toISOString(),command_id:null,action:null};
   else{session={...session,stage:'finalized',solution_snapshot:lastPayload.snapshot,solution_temperature_c:lastPayload.solution_temperature_c,final_reading:{...lastPayload.snapshot,moisture:session.soil_snapshot.moisture,temperature:session.soil_snapshot.temperature},command_id:null,action:null};lastFinalized=session;}
   return json({ok:true,session_id:sample,stage:session.stage});
  }
  assert.equal(options.headers.Authorization,'Bearer user-session');
  if(u.pathname==='/auth/v1/user')return json({id:'owner',email:'owner@example.com',email_confirmed_at:'2026-01-01'});
  if(u.pathname==='/rest/v1/profiles')return json([{id:'owner',display_name:'Owner',status:approved?'approved':'suspended'}]);
  if(u.pathname==='/rest/v1/device_assignments'){
   assert.equal(u.searchParams.get('user_id'),'eq.owner');assert.equal(u.searchParams.get('ended_at'),'is.null');
   return json([{device_id:device,devices:{id:device,label:'ESP32',serial_number:'SERIAL',state:'active'}}]);
  }
  if(u.pathname==='/rest/v1/sampling_sessions'){
   assert.equal(u.searchParams.get('device_id'),'eq.'+device);
   return json(u.searchParams.get('stage')==='eq.finalized'?(lastFinalized?[lastFinalized]:[]):session?[session]:[]);
  }
  if(u.pathname==='/rest/v1/rpc/sampling_start'){
   assert.equal(body.p_device_id,device);assert.deepEqual(body.p_context,{parcel:'Parcela 1'});
   session ||= {id:sample,device_id:device,user_id:'owner',stage:'soil',context:body.p_context,soil_snapshot:null,solution_snapshot:null};
   return json({session});
  }
  if(u.pathname==='/rest/v1/rpc/sampling_action'){
   assert.equal(body.p_session_id,sample);
   session={...session,stage:body.p_action,command_id:body.p_command_id,action:body.p_action,command_expires_at:new Date(Date.now()+120000).toISOString()};
   return json({session});
  }
  throw Error('Unexpected API request');
 };
 const app=await createApplication({environment:'test',port:0,appUrl:'http://localhost:3000',supabaseUrl:'https://example.supabase.co',supabasePublishableKey:'sb_publishable_test'},http);
 t.after(()=>app.close());await app.listen(0,'127.0.0.1');const base=await app.getUrl();
 const userHeaders={Cookie:'allpatech_access=user-session',Origin:'http://localhost:3000','Content-Type':'application/json'};
 const post=(path,body,headers=userHeaders)=>fetch(base+path,{method:'POST',headers,body:JSON.stringify(body)});
 assert.equal((await fetch(base+'/api/sampling')).status,401);assert.equal(remoteCalls,0);
 assert.equal((await post('/api/sampling/start',{device_id:device,context:{}},{...userHeaders,Origin:'https://other.example'})).status,403);assert.equal(remoteCalls,0);
 approved=false;assert.equal((await fetch(base+'/api/sampling',{headers:userHeaders})).status,403);approved=true;
 assert.equal((await fetch(base+'/api/sampling?device_id='+other,{headers:userHeaders})).status,404);
 const initial=await (await fetch(base+'/api/sampling',{headers:userHeaders})).json();assert.equal(initial.devices[0].id,device);assert.equal(initial.session,null);
 assert.equal((await fetch(base+'/api/device/sampling')).status,401);
 const hardwareHeaders={Authorization:'Bearer '+deviceToken,'Content-Type':'application/json'};
 assert.equal((await (await fetch(base+'/api/device/sampling',{headers:hardwareHeaders})).json()).stage,'idle');
 assert.equal((await post('/api/sampling/start',{device_id:device,context:{geoSelection:{confirmed:true,soil:{}}}})).status,400);
 const started=await post('/api/sampling/start',{device_id:device,context:{parcel:'Parcela 1'}});assert.equal(started.status,201);assert.equal((await started.json()).session.stage,'soil');
 const repeat=await (await post('/api/sampling/start',{device_id:device,context:{parcel:'Parcela 1'}})).json();assert.equal(repeat.session.id,sample);
 const waiting=await (await post('/api/sampling/'+sample+'/action',{action:'capture_soil',command_id:command})).json();assert.equal(waiting.session.stage,'capture_soil');assert.equal(waiting.session.soil_snapshot,null);
 const deviceState=await (await fetch(base+'/api/device/sampling',{headers:hardwareHeaders})).json();assert.equal(deviceState.command_id,command);
 assert.equal((await post('/api/device/sampling/ack',{},hardwareHeaders)).status,400);
 const soil={ph:null,moisture:41.8,temperature:23.5,ec:null,boot_id:'0'.repeat(16),sequence:1,quality:{moisture:{calibrated:false,estimated:true,method:'relative_adc'},temperature:{calibrated:true,medium:'soil'}},raw:{moisture:{adc:2200,mv:2050}}};
 const soilAck={session_id:sample,command_id:command,action:'capture_soil',snapshot:soil};
 assert.equal((await post('/api/device/sampling/ack',{...soilAck,session_id:other},hardwareHeaders)).status,403);
 assert.equal((await post('/api/device/sampling/ack',{...soilAck,command_id:other},hardwareHeaders)).status,409);
 const captured=await post('/api/device/sampling/ack',soilAck,hardwareHeaders);assert.equal(captured.status,201);assert.equal((await captured.json()).stage,'solution');
 assert.equal((await (await fetch(base+'/api/sampling',{headers:userHeaders})).json()).session.soil_snapshot.temperature,23.5);
 await post('/api/sampling/'+sample+'/action',{action:'capture_solution',command_id:secondCommand});
 const solution={...soil,ph:7.29,moisture:90,temperature:24,ec:0.5,sequence:2,quality:{...soil.quality,ph:{calibrated:false,estimated:true,method:'manual_unverified'},ec:{calibrated:false,estimated:true,method:'solution_tds_estimate'},temperature:{calibrated:true,medium:'solution'}}};
 const solutionAck={session_id:sample,command_id:secondCommand,action:'capture_solution',snapshot:solution,solution_temperature_c:24};
 assert.equal((await post('/api/device/sampling/ack',{...solutionAck,solution_temperature_c:null},hardwareHeaders)).status,400);
 const finished=await post('/api/device/sampling/ack',solutionAck,hardwareHeaders);assert.equal(finished.status,201);assert.equal((await finished.json()).stage,'finalized');
 const finalState=await (await fetch(base+'/api/sampling',{headers:userHeaders})).json();
 assert.equal(finalState.latestFinalized.final_reading.moisture,41.8);assert.equal(finalState.latestFinalized.final_reading.temperature,23.5);
 assert.equal(finalState.latestFinalized.solution_temperature_c,24);assert.equal(lastPayload.snapshot.ec,0.5);
});
