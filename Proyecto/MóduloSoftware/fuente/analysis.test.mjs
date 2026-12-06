import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {assessConfiguredCrop,assessCatalog,assessNumericCatalog,textureClass} from './shared/analysis.js';
import {validTelemetry} from './shared/telemetry.js';
import {readingUnit,readingState} from './shared/telemetry.js';
import {soilSource} from './shared/geo.js';
import {createApplication} from './backend/dist/application.js';
const catalog=JSON.parse(await readFile(new URL('./data/crop-criteria.json',import.meta.url),'utf8'));
test('150 configured crops preserve numeric CC, user CE policy and USDA textures',()=>{
 assert.equal(catalog.crops.length,150);
 assert.equal(new Set(catalog.crops.map(c=>c.id)).size,150);
 for(const c of catalog.crops){assert.ok(c.ph.every(Number.isFinite));assert.ok(c.soilMoistureCC.every(Number.isFinite));assert.ok(Number.isFinite(c.ecMax));assert.ok(c.textures.length);}
 assert.equal(catalog.crops.find(c=>c.id===7).ecMax,1.7);
 assert.equal(catalog.crops.find(c=>c.id===52).ecMax,3.9);
 assert.equal(catalog.crops.find(c=>c.id===71).ecMax,11.4);
});
test('raw channels stay missing; HR and soil temperature cannot masquerade as %CC and air',()=>{
 const crop=catalog.crops[0];
 const raw={ph:null,moisture:null,temperature:24.25,ec:null,quality:{temperature:{calibrated:true,medium:'soil'}},raw:{}};
 assert.ok(validTelemetry(raw));assert.ok(!validTelemetry({...raw,ph:'7'}));
 const result=assessConfiguredCrop(raw,crop,{texture:'Sandy Loam'});
 assert.equal(result.matched,1);assert.equal(result.evaluated,1);assert.equal(result.status,'incomplete');
 assert.equal(result.checks.find(c=>c.key==='temperature').status,'missing');
 const mismatched={...raw,moisture:80,ec:1,quality:{moisture:{calibrated:true,method:'relative_percent'},ec:{calibrated:true,method:'EC1:5'}}};
 assert.equal(assessConfiguredCrop(mismatched,crop).checks.find(c=>c.key==='moisture').status,'missing');
 assert.equal(assessConfiguredCrop(mismatched,crop).checks.find(c=>c.key==='ec').status,'missing');
});
test('estimated numbers are displayed with explicit quality and never counted as calibrated crop matches',()=>{
 const row={ph:7.3,moisture:44,temperature:23,ec:0.5,quality:{
  ph:{calibrated:false,estimated:true,method:'manual_unverified',medium:'soil_extract'},
  moisture:{calibrated:false,estimated:true,method:'relative_adc',medium:'soil'},
  ec:{calibrated:false,estimated:true,method:'solution_tds_estimate',medium:'aqueous_solution'},
  temperature:{calibrated:true,method:'DS18B20',medium:'soil'}
 }};
 assert.ok(validTelemetry(row));assert.equal(readingUnit(row,'moisture'),'% rel.');
 assert.equal(readingState(row,'ph'),'Estimado');assert.equal(readingState(row,'temperature'),'Lectura directa');
 const result=assessConfiguredCrop(row,catalog.crops[0],{texture:'Sandy Loam'});
 assert.equal(result.matched,1);assert.equal(result.estimatedEvaluated,1);assert.equal(result.evaluated,2);assert.equal(result.status,'preliminary-limitations');
 const contradictory={...row,quality:{...row.quality,ph:{...row.quality.ph,calibrated:true}}};
 assert.equal(validTelemetry(contradictory),false);
 assert.equal(validTelemetry({...row,quality:{...row.quality,moisture:{calibrated:false}}}),false);
 assert.equal(validTelemetry({...row,quality:{...row.quality,ec:{...row.quality.ec,method:'ECe'}}}),false);
});
test('preliminary pH shows estimated matches and exclusions without inventing humidity or CE equivalence',()=>{
 const crop=catalog.crops[0];
 const row={ph:4.5,moisture:80,temperature:24,ec:1,quality:{
  ph:{calibrated:false,estimated:true,method:'manual_unverified',medium:'soil_extract'},
  moisture:{calibrated:false,estimated:true,method:'relative_adc'},
  temperature:{calibrated:true,medium:'soil'},
  ec:{calibrated:false,estimated:true,method:'solution_tds_estimate'}
 }};
 const result=assessConfiguredCrop(row,crop,{texture:'Sandy Loam'});
 assert.equal(result.status,'preliminary');assert.equal(result.estimatedMatched,1);
 assert.equal(result.matched,1);assert.equal(result.evaluated,2);assert.equal(result.verifiedEvaluated,1);
 assert.equal(result.checks.find(c=>c.key==='ph').status,'match_estimated');
 for(const key of ['moisture','temperature','ec'])assert.equal(result.checks.find(c=>c.key===key).status,'missing');
 assert.equal(result.checks.find(c=>c.key==='moisture').value,80);
 const outside=assessConfiguredCrop({...row,ph:9},crop,{texture:'Sandy Loam'});
 assert.equal(outside.status,'preliminary-limitations');assert.equal(outside.checks[0].status,'outside_estimated');
 const sameMethod={...crop,ecMethod:'solution_tds_estimate',ecOperator:'<',ecMax:1};
 assert.equal(assessConfiguredCrop(row,sameMethod,{texture:'Sandy Loam'}).checks.find(c=>c.key==='ec').status,'outside_estimated');
 const ranked=assessCatalog(row,[{...crop,id:2,ph:[8,9]},crop],{texture:'Sandy Loam'});
 assert.equal(ranked[0].id,crop.id);
});
test('saved OpenLandMap class changes texture result; full compatibility requires every comparable channel',()=>{
 const context={geoSelection:{confirmed:true,soil:{lat:-12,lon:-77,depthCm:0,source:soilSource,status:'estimated',texture:{code:9,name:'Franco arenoso'}}}};
 assert.equal(textureClass(context),'Sandy Loam');
 const crop={...catalog.crops[0],ecMethod:'ECe'};
 const reading={ph:4.5,moisture:80,temperature:24,ec:1,quality:{ph:{calibrated:true,medium:'soil_extract'},moisture:{calibrated:true,method:'percent_field_capacity'},temperature:{calibrated:true,medium:'air'},ec:{calibrated:true,method:'ECe'}}};
 assert.equal(assessConfiguredCrop(reading,crop,context).status,'compatible');
 assert.equal(assessConfiguredCrop(reading,crop,{texture:'Clay'}).status,'limitations');
 assert.equal(assessConfiguredCrop({...reading,ec:1.5},crop,context).status,'limitations');
 assert.equal(assessCatalog(reading,catalog.crops,context).length,150);
});
test('telemetry HTTP authorizes real flow, preserves nulls and requires an approved analysis session',async t=>{
 let calls=0,emptyHistory=true,activeSamplingSession=null;
 const row={device_id:'11111111-1111-4111-8111-111111111111',ph:null,moisture:null,temperature:24.25,ec:null,quality:{temperature:{calibrated:true,medium:'soil'}},raw:{ph:{adc:1813,mv:1649}},measured_at:new Date().toISOString()};
 let historicalEC=null;
 const json=data=>new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json'}});
 const app=await createApplication({environment:'test',port:0,appUrl:'http://localhost:3000',supabaseUrl:'https://example.supabase.co',supabasePublishableKey:'sb_publishable_test'},async(url,options)=>{
  calls++;const path=new URL(url).pathname;
  if(path==='/rest/v1/rpc/ingest_device_telemetry'){const body=JSON.parse(options.body);assert.equal(body.p_token,'a'.repeat(64));assert.equal(body.p_payload.ph,null);assert.equal(options.headers.Authorization,undefined);return json({ok:true});}
  assert.equal(options.headers.Authorization,'Bearer session');
  if(path==='/auth/v1/user')return json({id:'owner',email:'owner@example.com',email_confirmed_at:'2026-01-01'});
  if(path==='/rest/v1/profiles')return json([{id:'owner',display_name:'Owner',status:'approved'}]);
  if(path==='/rest/v1/sampling_sessions')return json(activeSamplingSession?[activeSamplingSession]:[]);
  if(path==='/rest/v1/device_telemetry'){
   const query=new URL(url).searchParams;
   if(query.get('ec')==='not.is.null'){assert.equal(query.get('device_id'),'eq.'+row.device_id);return json(historicalEC?[historicalEC]:[]);}
   return json(emptyHistory?[]:[row]);
  }
  if(path==='/rest/v1/crop_criteria')return json(catalog.crops.map(criteria=>({criteria})));
  throw Error('Unexpected remote request');
 });
 t.after(()=>app.close());await app.listen(0,'127.0.0.1');const base=await app.getUrl();
 const post=(path,body,headers={})=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
 assert.equal((await post('/api/device/telemetry',{})).status,401);
 assert.equal((await post('/api/device/telemetry',{}, {Authorization:'Bearer '+'a'.repeat(64)})).status,400);
 assert.equal((await fetch(base+'/api/telemetry/history')).status,401);
 assert.equal((await post('/api/analysis',{context:{}},{Origin:'http://localhost:3000'})).status,401);
 assert.equal((await post('/api/analysis',{context:{}},{Origin:'https://other.example'})).status,403);
 assert.equal(calls,0);
 const emptyLatest=await fetch(base+'/api/telemetry/latest',{headers:{Cookie:'allpatech_access=session'}});
 assert.equal(emptyLatest.status,404);assert.match(emptyLatest.headers.get('content-type'),/json/);assert.match((await emptyLatest.json()).error,/Todavía no hay/);
 const emptyRows=await fetch(base+'/api/telemetry/history',{headers:{Cookie:'allpatech_access=session'}});
 assert.equal(emptyRows.status,200);assert.deepEqual((await emptyRows.json()).readings,[]);
 emptyHistory=false;
 const payload={...row,boot_id:'0'.repeat(16),sequence:0};delete payload.measured_at;
 const saved=await post('/api/device/telemetry',payload,{Authorization:'Bearer '+'a'.repeat(64)});
 assert.equal(saved.status,201);assert.equal((await saved.json()).ok,true);
 const history=await fetch(base+'/api/telemetry/history',{headers:{Cookie:'allpatech_access=session'}});
 assert.equal(history.status,200);assert.equal((await history.json()).readings[0].ph,null);
 const analyzed=await post('/api/analysis',{context:{texture:'Sandy Loam'}},{Origin:'http://localhost:3000',Cookie:'allpatech_access=session'});
 assert.equal(analyzed.status,201);const result=await analyzed.json();assert.equal(result.results.length,150);
 assert.equal(result.reading.temperature,24.25);assert.ok(result.results.every(c=>c.status!=='compatible'));
 assert.equal(result.previousEC,null);assert.equal(result.ecHistoryStatus,'missing');
 historicalEC={...row,ec:0.4,measured_at:'2026-11-12T12:00:00Z',quality:{...row.quality,ec:{calibrated:false,estimated:true,method:'solution_tds_estimate'}}};
 const historical=await post('/api/analysis',{context:{texture:'Sandy Loam'}},{Origin:'http://localhost:3000',Cookie:'allpatech_access=session'});
 assert.equal(historical.status,201);const snapshot=await historical.json();
 assert.equal(snapshot.previousEC.ec,0.4);assert.equal(snapshot.previousEC.timestamp,historicalEC.measured_at);
 assert.equal(snapshot.reading.ec,null);assert.equal(snapshot.ecHistoryStatus,'found');
 assert.ok(snapshot.results.every(c=>c.checks.find(check=>check.key==='ec').value===null));
 assert.ok(snapshot.results.every(c=>c.checks.find(check=>check.key==='ec').status==='missing'));
 row.ph=4.5;row.quality.ph={calibrated:false,estimated:true,method:'manual_unverified',medium:'soil_extract'};
 const preliminary=await post('/api/analysis',{context:{texture:'Sandy Loam'}},{Origin:'http://localhost:3000',Cookie:'allpatech_access=session'});
 assert.equal(preliminary.status,201);
 const candidate=(await preliminary.json()).results.find(c=>c.id===1);
 assert.equal(candidate.status,'numeric-incomplete');assert.equal(candidate.estimatedMatched,0);
 assert.equal(candidate.checks.find(c=>c.key==='ph').status,'match');
 assert.equal(candidate.checks.find(c=>c.key==='temperature').status,'match');
 activeSamplingSession={id:'22222222-2222-4222-8222-222222222222',device_id:row.device_id,stage:'solution',context:{texture:'Clay'},soil_snapshot:{moisture:35,temperature:21},solution_snapshot:null};
 const pending=await (await post('/api/analysis',{context:{texture:'Sandy Loam'}},{Origin:'http://localhost:3000',Cookie:'allpatech_access=session'})).json();
 assert.equal(pending.source,'sampling-session');assert.equal(pending.samplingPending,true);assert.equal(pending.reading,null);assert.deepEqual(pending.results,[]);
 const finalReading={...row,ph:6.7,moisture:35,temperature:21,ec:0.4,timestamp:'2026-12-03T15:00:00Z',quality:{...row.quality,moisture:{calibrated:false,estimated:true,method:'relative_adc'},ec:{calibrated:false,estimated:true,method:'solution_tds_estimate'}}};
 activeSamplingSession={...activeSamplingSession,stage:'finalized',final_reading:finalReading,soil_captured_at:'2026-12-03T14:59:00Z',solution_captured_at:'2026-12-03T15:00:00Z',solution_temperature_c:25};
 const finished=await (await post('/api/analysis',{context:{texture:'Sandy Loam'}},{Origin:'http://localhost:3000',Cookie:'allpatech_access=session'})).json();
 assert.equal(finished.samplingPending,false);assert.equal(finished.reading.moisture,35);assert.equal(finished.reading.temperature,21);assert.equal(finished.reading.ph,6.7);assert.equal(finished.reading.ec,0.4);
 assert.equal(finished.context.texture,'Clay');assert.equal(finished.previousEC,null);assert.equal(finished.source,'sampling-session');
 assert.ok(finished.results.every(c=>c.checks.find(check=>check.key==='texture').value==='Clay'));
 activeSamplingSession={...activeSamplingSession,stage:'soil',final_reading:null};
 const another=await (await post('/api/analysis',{context:{}},{Origin:'http://localhost:3000',Cookie:'allpatech_access=session'})).json();
 assert.equal(another.reading,null);assert.equal(another.samplingPending,true);
});
test('numeric mode compares every supplied number, handles missing CE and never certifies calibration',()=>{
 const crop={id:1,name:'Chirimoya',ph:[6,7.5],soilMoistureCC:[70,80],temperature:[17,25],ecMax:1.5,ecOperator:'<',textures:['Sandy Clay Loam']};
 const reading={ph:7.29,moisture:41.8,temperature:23.5,ec:null};
 const result=assessNumericCatalog(reading,[crop],{texture:'Sandy Clay Loam'})[0];
 assert.deepEqual(result.checks.map(c=>c.status),['match','outside','match','missing','match']);
 assert.equal(result.matched,3);assert.equal(result.evaluated,4);assert.equal(result.verifiedEvaluated,0);
 assert.equal(result.comparisonBasis,'numeric_only');
 const complete=assessNumericCatalog({...reading,moisture:70,ec:1.4},[crop],{texture:'Sandy Clay Loam'})[0];
 assert.equal(complete.status,'numeric-match');assert.equal(complete.matched,5);
 assert.equal(assessNumericCatalog({...reading,ph:6,moisture:80,ec:1.5},[crop],{texture:'Sandy Clay Loam'})[0].checks[3].status,'outside');
 assert.equal(assessNumericCatalog({...reading,ph:7.5},[crop],{})[0].checks[0].status,'match');
 assert.equal(assessNumericCatalog({...reading,ph:'7.29'},[crop],{})[0].checks[0].status,'missing');
 const rows=assessNumericCatalog(reading,Array.from({length:150},(_,i)=>({...crop,id:i+1})),{texture:'Sandy Clay Loam'});
 assert.equal(rows.length,150);assert.ok(rows.every(c=>c.matched===3));
});
