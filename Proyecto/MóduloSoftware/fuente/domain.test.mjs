import {test} from 'node:test';import assert from 'node:assert/strict';
import {validateReading,validateDatabase,classify} from './shared/domain.js';
const r={ph:6.5,moisture:48,temperature:24,ec:1.2};
const soil={id:'1',name:'Ejemplo',ranges:{ph:[6,7],moisture:[30,60],temperature:[18,30],ec:[.4,1.8]},crops:['Cultivo'],recommendations:[]};
test('rechaza datos incompletos, no numéricos y fuera de rango',()=>{assert.ok(validateReading(r));for(const bad of [{...r,ph:15},{...r,ec:-1},{...r,moisture:'48'},{ph:6}])assert.equal(validateReading(bad),false);});
test('valida catálogo y rangos',()=>{assert.ok(validateDatabase({version:1,soils:[soil]}));assert.equal(validateDatabase({version:1,soils:[{...soil,ranges:{}}]}),false);assert.equal(validateDatabase({version:1,soils:[soil,soil]}),false);});
test('devuelve todas las coincidencias, sin inventar una clasificación',()=>{assert.deepEqual(classify(r,{soils:[]}),[]);assert.equal(classify(r,{soils:[soil]}).length,1);assert.equal(classify({...r,ph:8},{soils:[soil]}).length,0);assert.equal(classify(r,{soils:[soil,{...soil,id:'2'}]}).length,2);});
