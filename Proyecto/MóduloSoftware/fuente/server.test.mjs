import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import os from 'node:os';import path from 'node:path';
import {createAppServer} from './legacy/server.mjs';

test('API real: autorización, validación, persistencia, historial y assets',async t=>{
 const temporary=await mkdtemp(path.join(os.tmpdir(),'allpatech-test-'));
 const catalogFile=path.join(temporary,'soils.json');await writeFile(catalogFile,JSON.stringify({version:1,soils:[]}));
 const server=createAppServer({runtimeDirectory:temporary,catalogFile,deviceToken:'test-only-token'});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 t.after(async()=>{await new Promise(resolve=>server.close(resolve));await rm(temporary,{recursive:true,force:true});});
 const url=`http://127.0.0.1:${server.address().port}`;
 const post=(body,authorized=true)=>fetch(url+'/api/readings',{method:'POST',headers:{'Content-Type':'application/json',...(authorized?{Authorization:'Bearer test-only-token'}:{})},body:JSON.stringify(body)});
 assert.equal((await fetch(url+'/')).status,200);
 assert.match((await (await fetch(url+'/')).text()),/AllpaTech/);
 assert.equal((await fetch(url+'/api/readings/latest')).status,404);
 assert.deepEqual((await (await fetch(url+'/api/readings/history')).json()).readings,[]);
 const reading={ph:6.5,moisture:48,temperature:24,ec:1.2};
 assert.equal((await post(reading,false)).status,401);assert.equal((await post({...reading,ph:16})).status,400);assert.equal((await post(reading)).status,201);
 const latest=await (await fetch(url+'/api/readings/latest')).json();assert.equal(latest.ph,6.5);assert.ok(Number.isFinite(Date.parse(latest.timestamp)));
 await writeFile(path.join(temporary,'readings.ndjson'),'invalid-line\n',{flag:'a'});
 const history=await (await fetch(url+'/api/readings/history?limit=1')).json();assert.equal(history.readings.length,1);assert.equal(history.readings[0].ec,1.2);
 assert.equal((await fetch(url+'/api/readings/history?limit=999')).status,400);
 assert.deepEqual(await (await fetch(url+'/api/soils')).json(),{version:1,soils:[]});
 const v2={version:2,crops:[{id:'test-crop',name:'Solo prueba',source:'Referencia ficticia de prueba',ecMethod:'EC1:5',ranges:{ph:[6,7],ec:[0,2]}}]};
 await writeFile(catalogFile,JSON.stringify(v2));assert.deepEqual(await (await fetch(url+'/api/soils')).json(),v2);
 assert.ok((await readFile(path.join(temporary,'readings.ndjson'),'utf8')).includes('"ph":6.5'));
});
