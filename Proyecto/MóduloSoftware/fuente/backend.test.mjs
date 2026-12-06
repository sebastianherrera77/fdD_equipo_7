import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createApplication} from './backend/dist/application.js';
import {validateEnvironment,resolveConfiguration,PROJECT_ROOT} from './backend/dist/config/configuration.js';

test('configuración validada, rutas estables y secretos fuera del estado público',()=>{
 assert.throws(()=>validateEnvironment({PORT:'abc'}),/PORT/);
 assert.throws(()=>validateEnvironment({PORT:'70000'}),/PORT/);
 assert.throws(()=>validateEnvironment({NODE_ENV:'otro'}),/NODE_ENV/);
 const config=resolveConfiguration({PORT:'3017',RUNTIME_DIRECTORY:'runtime',DEVICE_TOKEN:'solo-prueba'});
 assert.equal(config.port,3017);assert.equal(config.runtimeDirectory,path.join(PROJECT_ROOT,'runtime'));assert.equal(config.deviceToken,'solo-prueba');
});

test('orígenes adicionales explícitos se normalizan y rechazan destinos inválidos',()=>{
 const config=resolveConfiguration({APP_ALLOWED_ORIGINS:' http://10.207.173.44:3000/, https://allpa.example, http://10.207.173.44:3000 '});
 assert.equal(config.appUrl,'http://localhost:3000');
 assert.deepEqual(config.allowedOrigins,['http://10.207.173.44:3000','https://allpa.example']);
 for(const origin of ['https://example.com/path','https://user:pass@example.com','https://example.com?x=1','https://example.com#x','file:///','null'])assert.throws(()=>validateEnvironment({APP_ALLOWED_ORIGINS:origin}),/APP_ALLOWED_ORIGINS/);
 assert.throws(()=>validateEnvironment({NODE_ENV:'production',APP_URL:'https://allpa.example',APP_ALLOWED_ORIGINS:'http://10.207.173.44:3000'}),/APP_ALLOWED_ORIGINS/);
});

test('la pantalla compartida exige ajustes completos y una clave independiente',()=>{
 const enabled={PRESENTATION_KEY:'a'.repeat(64),PRESENTATION_OWNER_ID:'88861756-f01f-49e7-b7dd-17e1c5ff141a',PRESENTATION_DEVICE_ID:'81fe30ab-9786-4e1d-909a-1939f2da4ac5',PRESENTATION_EXPIRES_AT:'2030-01-01T00:00:00.000Z'};
 const config=resolveConfiguration(enabled);assert.equal(config.presentationKey,enabled.PRESENTATION_KEY);assert.equal(config.presentationDeviceId,enabled.PRESENTATION_DEVICE_ID);
 assert.equal(resolveConfiguration({}).presentationKey,undefined);
 assert.throws(()=>resolveConfiguration({PRESENTATION_KEY:'a'.repeat(64)}),/PRESENTATION/);
 assert.throws(()=>resolveConfiguration({...enabled,PRESENTATION_KEY:'clave-corta'}),/PRESENTATION_KEY/);
 assert.throws(()=>resolveConfiguration({...enabled,PRESENTATION_OWNER_ID:'otro'}),/PRESENTATION_OWNER_ID/);
 assert.throws(()=>resolveConfiguration({...enabled,PRESENTATION_EXPIRES_AT:'sin-fecha'}),/PRESENTATION_EXPIRES_AT/);
});

test('NestJS mantiene el contrato del ESP32, sirve el dashboard y recupera históricos',async t=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'allpatech-nest-'));
 const catalogFile=path.join(directory,'catalog.json');await writeFile(catalogFile,JSON.stringify({version:1,soils:[]}));
 const options={environment:'test',host:'127.0.0.1',port:0,deviceToken:'solo-prueba',runtimeDirectory:directory,catalogFile,supabaseUrl:undefined,supabasePublishableKey:undefined};
 let app=await createApplication(options);
 t.after(async()=>{await app.close();await rm(directory,{recursive:true,force:true});});
 await app.listen(0,'127.0.0.1');let base=await app.getUrl();
 const send=(body,token='solo-prueba')=>fetch(base+'/api/readings',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify(body)});
 const example={ph:6.5,moisture:48,temperature:24,ec:1.2};
 const html=await fetch(base+'/');assert.equal(html.status,200);assert.match(await html.text(),/AllpaTech/);
 assert.equal((await fetch(base+'/app.js')).status,200);
 const health=await fetch(base+'/api/health');assert.equal(health.status,200);assert.equal(health.headers.get('cache-control'),'no-store');assert.equal((await health.json()).userAccounts,'not-configured');
 assert.equal((await fetch(base+'/api/readings/latest')).status,404);
 assert.equal((await send(example,'incorrecto')).status,401);
 assert.equal((await send({...example,ph:16})).status,400);
 assert.equal((await send(null)).status,400);
 assert.equal((await fetch(base+'/api/readings',{method:'POST',headers:{'Content-Type':'application/json'},body:'{invalid'})).status,400);
 assert.equal((await fetch(base+'/api/readings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({padding:'a'.repeat(5000)})})).status,413);
 assert.equal((await send(example)).status,201);
 const latest=await (await fetch(base+'/api/readings/latest')).json();assert.equal(latest.ph,6.5);assert.ok(Number.isFinite(Date.parse(latest.timestamp)));
 await Promise.all(Array.from({length:4},(_,i)=>send({...example,ph:6+i*.1})));
 const history=await (await fetch(base+'/api/readings/history?limit=2')).json();assert.equal(history.readings.length,2);assert.equal(history.truncated,true);
 assert.equal((await fetch(base+'/api/readings/history?limit=999')).status,400);
 await writeFile(path.join(directory,'readings.ndjson'),'bad-line\n',{flag:'a'});
 const persisted=await readFile(path.join(directory,'readings.ndjson'),'utf8');assert.equal(persisted.split('\n').filter(s=>s.startsWith('{')).length,5);
 const v2={version:2,crops:[{id:'demo',name:'Solo prueba',source:'Fuente ficticia de prueba',ecMethod:'EC1:5',ranges:{ph:[6,7],ec:[0,2]}}]};await writeFile(catalogFile,JSON.stringify(v2));assert.deepEqual(await (await fetch(base+'/api/soils')).json(),v2);
 await app.close();app=await createApplication(options);await app.listen(0,'127.0.0.1');base=await app.getUrl();
 assert.equal((await fetch(base+'/api/readings/latest')).status,404);
 const restored=await (await fetch(base+'/api/readings/history?limit=500')).json();assert.equal(restored.readings.length,5);
 const missing=await fetch(base+'/api/no-existe');assert.equal(missing.status,404);assert.equal(typeof (await missing.json()).error,'string');
});
