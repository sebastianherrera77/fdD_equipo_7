import {test} from 'node:test';
import assert from 'node:assert/strict';
import {samplingDisplayReading,samplingDisplaySource} from './src/sampling-display.js';
const device='11111111-1111-4111-8111-111111111111';
const raw={device_id:device,ph:7.3,moisture:96,temperature:28,ec:.5,timestamp:'2026-12-03T12:02:00Z',quality:{ph:{calibrated:false,estimated:true,method:'manual_unverified'},moisture:{calibrated:false,estimated:true,method:'relative_adc'},temperature:{calibrated:true,medium:'solution'},ec:{calibrated:false,estimated:true,method:'solution_tds_estimate'}}};
const session={id:'sample',device_id:device,stage:'solution',soil_captured_at:'2026-12-03T12:00:00Z',soil_snapshot:{moisture:41.8,temperature:22.5,quality:{moisture:{calibrated:false,estimated:true,method:'relative_adc'},temperature:{calibrated:true,medium:'soil'}}}};

test('display freezes soil values and their quality while leaving telemetry immutable',()=>{
 const original=structuredClone(raw);
 const shown=samplingDisplayReading(raw,session);
 assert.equal(shown.moisture,41.8);assert.equal(shown.temperature,22.5);
 assert.equal(shown.ph,7.3);assert.equal(shown.ec,.5);
 assert.equal(shown.quality.temperature.medium,'soil');assert.equal(shown.timestamp,raw.timestamp);
 assert.deepEqual(raw,original);
 assert.equal(samplingDisplaySource(raw,session,'temperature').timestamp,session.soil_captured_at);
 assert.equal(samplingDisplaySource(raw,session,'ph').frozen,false);
 assert.equal(samplingDisplayReading(raw,{...session,stage:'capture_solution'}).temperature,22.5);
});

test('finalized display uses only the consolidated sample, never newer mixture readings',()=>{
 const final={...raw,moisture:41.8,temperature:22.5,ph:7.1,ec:.4};
 const completed={...session,stage:'finalized',solution_captured_at:'2026-12-03T12:01:00Z',final_reading:final};
 assert.equal(samplingDisplayReading({...raw,ph:9,moisture:99},completed),final);
 assert.equal(samplingDisplaySource(raw,completed,'ph').timestamp,completed.solution_captured_at);
 assert.equal(samplingDisplaySource(raw,completed,'moisture').timestamp,session.soil_captured_at);
 assert.match(samplingDisplaySource(raw,completed,'ph').label,/muestra finalizada/);
 assert.equal(samplingDisplayReading(raw,{...completed,final_reading:{ph:7}}),null);
});

test('soil and cancelled sessions keep raw telemetry; different devices cannot be mixed',()=>{
 assert.equal(samplingDisplayReading(raw,null),raw);
 assert.equal(samplingDisplayReading(raw,{...session,stage:'soil'}),raw);
 assert.equal(samplingDisplayReading(raw,{...session,stage:'capture_soil'}),raw);
 assert.equal(samplingDisplayReading(raw,{...session,stage:'cancelled'}),raw);
 const other={...raw,device_id:'other'};
 const shown=samplingDisplayReading(other,session);
 assert.equal(shown.device_id,device);assert.equal(shown.ph,null);assert.equal(shown.ec,null);
 assert.equal(shown.temperature,22.5);assert.equal(shown.moisture,41.8);
 assert.equal(samplingDisplayReading(null,session).temperature,22.5);
});
