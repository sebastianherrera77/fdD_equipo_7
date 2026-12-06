import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseCatalog,assessCrop,alertsFor,filterReadings,connectionState,createDemoRows,validateCropCatalog} from './shared/model.js';
const crop={id:'test',name:'Cultivo de prueba',source:'Referencia de prueba',ecMethod:'EC1:5',ranges:{ph:[6,7],ec:[0,2]},textures:['Franco']};
const r={ph:6.5,moisture:45,temperature:24,ec:1.2,timestamp:'2026-11-12T15:00:00.000Z',source:'esp32'};
test('no compara CE entre métodos incompatibles y no inventa textura',()=>{
 const assessment=assessCrop(r,crop,{});assert.equal(assessment.status,'incomplete');assert.equal(assessment.checks.find(c=>c.key==='ec').status,'missing');assert.equal(assessment.checks.find(c=>c.key==='texture').status,'missing');
 assert.equal(assessCrop(r,crop,{ecMethod:'EC1:5',texture:'Franco'}).status,'compatible');
 assert.equal(assessCrop({...r,ph:8},crop,{ecMethod:'EC1:5',texture:'Franco'}).status,'limitations');
});
test('rechaza catálogos sin fuente, rangos válidos o con ids duplicados y conserva formato anterior',()=>{
 assert.equal(validateCropCatalog({version:2,crops:[crop]}),true);assert.equal(validateCropCatalog({version:2,crops:[{...crop,source:''}]}),false);assert.equal(validateCropCatalog({version:2,crops:[crop,crop]}),false);assert.equal(validateCropCatalog({version:2,crops:[{...crop,ranges:{ph:[7,6],ec:[0,2]}}]}),false);assert.equal(parseCatalog({version:1,soils:[]}).kind,'legacy');assert.throws(()=>parseCatalog({version:3}));
});
test('sin lectura o calibración no da por válida una humedad',()=>{
 assert.equal(assessCrop(null,crop,{ecMethod:'EC1:5',texture:'Franco'}).status,'incomplete');
 const extended={...crop,ranges:{...crop.ranges,moisture:[30,60]}};assert.equal(assessCrop(r,extended,{ecMethod:'EC1:5',texture:'Franco'}).checks.find(c=>c.key==='moisture').status,'missing');
});
test('filtra fechas y origen sin mezclar demostración y reales',()=>{
 const rows=[r,{...r,timestamp:'2026-11-12T14:00:00Z',source:'demo'},{...r,timestamp:'2026-11-10T14:00:00Z'}];
 assert.equal(filterReadings(rows,{hours:24,now:Date.parse(r.timestamp)}).length,2);assert.equal(filterReadings(rows,{hours:'all',source:'esp32'}).length,2);assert.equal(filterReadings(rows,{from:'2026-11-12T14:30:00Z',to:'2026-11-12T15:30:00Z'}).length,1);
});
test('conexión y alertas distinguen datos recientes, antiguos y simulados',()=>{
 assert.equal(connectionState(r,'demo').tone,'demo');assert.equal(connectionState(null,'live').tone,'offline');assert.equal(connectionState(r,'live',Date.parse(r.timestamp)+1000).tone,'online');assert.equal(connectionState(r,'live',Date.parse(r.timestamp)+30000).tone,'warning');assert.equal(alertsFor(r,{}).length,0);assert.equal(alertsFor(r,{ph:[7,8]}).length,1);
});
test('las series de demostración siempre identifican su origen',()=>{const rows=createDemoRows();assert.equal(rows.length,48);assert.ok(rows.every(r=>r.source==='demo'));});
