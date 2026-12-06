import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PresentationService} from './backend/dist/presentation/presentation.service.js';
import {createApplication} from './backend/dist/application.js';

const key='b'.repeat(64),owner='11111111-1111-4111-8111-111111111111',device='22222222-2222-4222-8222-222222222222';
const config=()=>({presentationKey:key,presentationOwnerId:owner,presentationDeviceId:device,presentationExpiresAt:new Date(Date.now()+3600000).toISOString()});
const reading=()=>({ph:7.2,moisture:40,temperature:24,ec:null,quality:{ph:{calibrated:false,estimated:true,method:'manual_unverified',medium:'soil_extract',token:'quality-secret'},moisture:{calibrated:false,estimated:true,method:'relative_adc',medium:'soil'},temperature:{calibrated:true,method:'DS18B20',medium:'soil'},ec:{calibrated:false,estimated:false,method:'solution_tds_estimate',medium:'aqueous_solution'}},raw:{secret:'raw-secret'},boot_id:'a'.repeat(16),sequence:1,device_id:'forged',user_id:'forged'});
const accepted=(id='1',extra={})=>({ok:true,id,user_id:owner,device_id:device,timestamp:new Date().toISOString(),duplicate:false,...extra});

test('presentation cache accepts only server-authorized scope, sanitizes values and preserves nulls',()=>{
 const service=new PresentationService(config());
 assert.throws(()=>service.read(undefined),/Presentación no disponible/);
 assert.throws(()=>service.read('c'.repeat(64)),/Presentación no disponible/);
 assert.equal(service.read(key).readings.length,0);
 for(const result of [accepted('bad-owner',{user_id:'other'}),accepted('bad-device',{device_id:'other'}),accepted('not-ok',{ok:false}),accepted('replay',{duplicate:true}),accepted('no-time',{timestamp:'invalid'})])service.record(result,reading());
 assert.equal(service.read(key).readings.length,0);
 const payload=reading();service.record(accepted('1'),payload);
 payload.quality.ph.method='mutated';payload.ph=1;
 const result=service.read(key);assert.equal(result.mode,'read-only');assert.equal(result.readings.length,1);
 const row=result.readings[0];assert.equal(row.ph,7.2);assert.equal(row.ec,null);assert.equal(row.quality.ph.method,'manual_unverified');
 assert.deepEqual(Object.keys(row).sort(),['ec','moisture','ph','quality','temperature','timestamp']);
 const serialized=JSON.stringify(result);for(const secret of ['raw-secret','quality-secret','forged',owner,device,key])assert.ok(!serialized.includes(secret));
 service.record(accepted('1'),{...reading(),ph:3});assert.equal(service.read(key).readings[0].ph,7.2);
 result.readings[0].ph=0;assert.equal(service.read(key).readings[0].ph,7.2);
});

test('presentation cache is bounded, ordered and expires without exposing stored readings',()=>{
 const settings=config(),service=new PresentationService(settings),start=Date.now()-200000;
 for(let index=125;index>=0;index--)service.record(accepted(String(index),{timestamp:new Date(start+index*1000).toISOString()}),reading());
 const result=service.read(key);assert.equal(result.readings.length,120);
 assert.equal(result.readings[0].timestamp,new Date(start+6000).toISOString());
 assert.equal(result.updatedAt,new Date(start+125000).toISOString());
 settings.presentationExpiresAt=new Date(Date.now()-1).toISOString();assert.throws(()=>service.read(key),/Presentación no disponible/);
 assert.throws(()=>new PresentationService({}).read(key),/Presentación no disponible/);
});

test('presentation HTTP exposes no mutation and caches only successful authorized telemetry',async t=>{
 let calls=0,scope=owner,duplicate=false;
 const http=async(url,options)=>{
  calls++;assert.match(new URL(url).pathname,/rpc\/ingest_device_telemetry$/);
  assert.equal(JSON.parse(options.body).p_token,'a'.repeat(64));
  return new Response(JSON.stringify(accepted(String(calls),{user_id:scope,duplicate})),{headers:{'Content-Type':'application/json'}});
 };
 const app=await createApplication({environment:'test',port:0,appUrl:'http://localhost:3000',...config(),supabaseUrl:'https://example.supabase.co',supabasePublishableKey:'sb_publishable_test'},http);
 t.after(()=>app.close());await app.listen(0,'127.0.0.1');const base=await app.getUrl();
 const view=cap=>fetch(base+'/api/presentation',{headers:cap?{'X-Presentation-Key':cap}:{}});
 const send=token=>fetch(base+'/api/device/telemetry',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(reading())});
 const shortcut=await fetch(base+'/presentacion',{redirect:'manual'});assert.equal(shortcut.status,302);assert.equal(shortcut.headers.get('location'),'/presentation.html#'+key);assert.equal(shortcut.headers.get('cache-control'),'no-store');
 assert.equal((await fetch(base+'/presentacion',{method:'POST'})).status,404);
 assert.equal((await view()).status,404);assert.equal((await view('c'.repeat(64))).status,404);
 assert.deepEqual((await(await view(key)).json()).readings,[]);assert.equal(calls,0);
 assert.equal((await send('bad')).status,401);assert.equal(calls,0);
 assert.equal((await send('a'.repeat(64))).status,201);
 const response=await view(key);assert.equal(response.headers.get('cache-control'),'no-store');assert.equal((await response.json()).readings.length,1);assert.equal(calls,1);
 scope='other';await send('a'.repeat(64));scope=owner;duplicate=true;await send('a'.repeat(64));
 assert.equal((await(await view(key)).json()).readings.length,1);
 assert.equal((await fetch(base+'/api/presentation',{method:'POST',headers:{'X-Presentation-Key':key}})).status,404);
});

const sharedSnapshot=()=>{
 const live={...reading(),device_id:device,timestamp:new Date().toISOString(),raw:{ph:{gpio:32,adc:2000,mv:1800,secret:'private-raw'},token:'private-raw'}};
 const captured={...live,ph:6.8,moisture:45,temperature:23,ec:0.5,quality:{...live.quality,ec:{calibrated:false,estimated:true,method:'solution_tds_estimate',medium:'aqueous_solution'}},captured_at:live.timestamp,user_id:owner,assignment_id:'private-assignment'};
 const session={id:'33333333-3333-4333-8333-333333333333',device_id:device,user_id:owner,assignment_id:'private-assignment',stage:'finalized',context:{texture:'Loam',parcel:'Muestra original',token:'private-context'},soil_snapshot:captured,solution_snapshot:captured,final_reading:captured,soil_captured_at:live.timestamp,solution_captured_at:live.timestamp,completed_at:live.timestamp};
 return {readings:[live],latest:live,previousEC:captured,sampling:{devices:[{id:device,label:'ESP32',serial_number:'SERIAL',user_id:owner}],session,latestFinalized:session},criteria:[{id:1,name:'Cultivo',scientificName:'Species',ph:[6,7],soilMoistureCC:[40,50],temperature:[20,25],ecMax:1,ecOperator:'<',textures:['Loam'],origin:'Catálogo'}],context:{texture:'Sand',parcel:'Otra ubicación',owner_id:owner},expiresAt:new Date(Date.now()+3600000).toISOString(),truncated:false};
};

test('full shared snapshot uses frozen analysis, strips private fields and singleflights its cache',async()=>{
 let calls=0,release;
 const source=sharedSnapshot();
 const http=async(url,options)=>{
  calls++;assert.equal(new URL(url).pathname,'/rest/v1/rpc/read_shared_dashboard');assert.equal(options.headers.Authorization,undefined);
  assert.equal(JSON.parse(options.body).p_share_key,key);
  return new Promise(resolve=>{release=()=>resolve(new Response(JSON.stringify(source),{headers:{'Content-Type':'application/json'}}));});
 };
 const service=new PresentationService({...config(),supabaseUrl:'https://example.supabase.co',supabasePublishableKey:'sb_publishable_test'},http);
 await assert.rejects(service.dashboard('c'.repeat(64)),/Presentación no disponible/);assert.equal(calls,0);
 const first=service.dashboard(key),second=service.dashboard(key);assert.equal(calls,1);release();
 const [a,b]=await Promise.all([first,second]);assert.deepEqual(a,b);assert.equal(a.mode,'read-only');
 assert.equal(a.latest.device_id,device);assert.equal(a.sampling.devices[0].id,device);
 assert.equal(a.analysis.reading.temperature,23);assert.equal(a.analysis.context.texture,'Loam');assert.equal(a.context.texture,'Sand');
 assert.equal(a.analysis.results[0].matched,5);assert.equal(a.analysis.source,'sampling-session');
 assert.equal(a.latest.raw.ph.adc,2000);assert.equal(a.latest.raw.ph.secret,undefined);assert.equal(a.sampling.session.user_id,undefined);
 assert.equal(a.sampling.session.context.token,undefined);
 const text=JSON.stringify(a);for(const secret of ['private-raw','private-assignment','private-context','quality-secret',owner,key])assert.ok(!text.includes(secret));
 a.readings[0].temperature=0;assert.equal((await service.dashboard(key)).readings[0].temperature,24);assert.equal(calls,1);
});

test('shared analysis waits for an active capture and rejects unscoped or revoked snapshots',async()=>{
 const source=sharedSnapshot();source.sampling.session.stage='solution';source.sampling.session.final_reading=null;
 const service=new PresentationService({...config(),supabaseUrl:'https://example.supabase.co',supabasePublishableKey:'sb_publishable_test'},async()=>new Response(JSON.stringify(source),{headers:{'Content-Type':'application/json'}}));
 const result=await service.dashboard(key);assert.equal(result.analysis.samplingPending,true);assert.equal(result.analysis.reading,null);assert.deepEqual(result.analysis.results,[]);
 const bad=sharedSnapshot();bad.readings[0].device_id='another-device';
 const unscoped=new PresentationService({...config(),supabaseUrl:'https://example.supabase.co',supabasePublishableKey:'sb_publishable_test'},async()=>new Response(JSON.stringify(bad),{headers:{'Content-Type':'application/json'}}));
 await assert.rejects(unscoped.dashboard(key),/Lecturas compartidas inválidas/);
 const revoked=new PresentationService({...config(),supabaseUrl:'https://example.supabase.co',supabasePublishableKey:'sb_publishable_test'},async()=>new Response(JSON.stringify({code:'42501'}),{status:403,headers:{'Content-Type':'application/json'}}));
 await assert.rejects(revoked.dashboard(key),/Presentación no disponible/);
});

test('context synchronization requires approved owner and origin; shared capability cannot mutate',async t=>{
 let caller=owner,updates=0,shared=sharedSnapshot();
 const http=async(url,options)=>{
  const path=new URL(url).pathname,json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
  if(path==='/auth/v1/user'){if(options.headers.Authorization!=='Bearer owner-session')return json({},401);return json({id:caller,email:'owner@example.com',email_confirmed_at:'2026-01-01'});}
  if(path==='/rest/v1/profiles')return json([{id:caller,status:'approved',display_name:'Owner'}]);
  if(path.endsWith('/read_shared_dashboard'))return json(shared);
  if(path.endsWith('/update_shared_dashboard_context')){
   assert.equal(options.headers.Authorization,'Bearer owner-session');const body=JSON.parse(options.body);assert.equal(body.p_share_key,key);
   updates++;shared.context=body.p_context;return json({ok:true,context:body.p_context,expiresAt:shared.expiresAt});
  }
  throw Error('Unexpected '+path);
 };
 const app=await createApplication({environment:'test',port:0,appUrl:'http://localhost:3000',...config(),supabaseUrl:'https://example.supabase.co',supabasePublishableKey:'sb_publishable_test'},http);
 t.after(()=>app.close());await app.listen(0,'127.0.0.1');const base=await app.getUrl();
 const get=()=>fetch(base+'/api/presentation/dashboard',{headers:{'X-Presentation-Key':key}});
 const post=(context,origin='http://localhost:3000',cookie='allpatech_access=owner-session')=>fetch(base+'/api/presentation/context',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin,Cookie:cookie,'X-Presentation-Key':key},body:JSON.stringify({context})});
 assert.equal((await fetch(base+'/api/presentation/dashboard')).status,404);
 assert.equal((await get()).status,200);
 assert.equal((await post({parcel:'blocked'},'https://evil.example')).status,403);
 assert.equal((await post({parcel:'blocked'},'http://localhost:3000','')).status,401);
 caller='44444444-4444-4444-8444-444444444444';assert.equal((await post({parcel:'blocked'})).status,403);caller=owner;
 assert.equal((await post({geoSelection:{confirmed:true,soil:{}}})).status,400);
 assert.equal(updates,0);
 assert.equal((await post({parcel:'Parcela compartida',texture:'Loam',token:'do-not-share',presentationPreferences:{interval:3,ecMethod:'solution_tds_estimate',moistureMethod:'relative_adc',thresholds:{ph:[4,8],ec:[4,1]},password:'do-not-share'}})).status,201);
 const snapshot=await(await get()).json();assert.equal(snapshot.context.parcel,'Parcela compartida');assert.equal(snapshot.context.token,undefined);assert.equal(updates,1);
 assert.deepEqual(snapshot.context.presentationPreferences,{interval:3,ecMethod:'solution_tds_estimate',moistureMethod:'relative_adc',thresholds:{ph:[4,8]}});
});
