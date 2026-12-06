import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PNG} from 'pngjs';
import {createApplication} from './backend/dist/application.js';
import {soilClasses,soilSource,effectiveTexture,validSoilContext} from './shared/geo.js';
import {assessCrop} from './shared/model.js';

const fixture={kind:'map-estimate',status:'estimated',lat:-12.05,lon:-77.03,depthCm:10,texture:soilClasses[5],source:soilSource,queriedAt:'2026-12-01T12:00:00Z',pixelBounds:[-77.04,-12.06,-77.02,-12.04]};
test('solo una textura confirmada se incorpora; referencia manual y ausencia de datos se conservan',()=>{
 assert.equal(validSoilContext(fixture),true);
 assert.equal(effectiveTexture({geoSelection:{confirmed:false,soil:fixture}}).origin,'missing');
 assert.equal(effectiveTexture({geoSelection:{confirmed:true,soil:fixture}}).value,'Franco arcillo arenoso');
 assert.equal(effectiveTexture({texture:'Franco',geoSelection:{confirmed:true,soil:fixture}}).origin,'manual');
 assert.equal(effectiveTexture({geoSelection:{confirmed:true,soil:{...fixture,status:'no-data',texture:null}}}).origin,'missing');
 assert.equal(validSoilContext({...fixture,texture:{code:6,name:'Inventado'}}),false);
 const crop={ranges:{ph:[6,7],ec:[0,2]},textures:['Franco arcillo arenoso'],ecMethod:'EC1:5'};
 const reading={ph:6.5,ec:1.2,moisture:40,temperature:24};
 const result=assessCrop(reading,crop,{ecMethod:'EC1:5',geoSelection:{confirmed:true,soil:fixture}});
 assert.equal(result.checks.find(c=>c.key==='texture').origin,'map');assert.equal(result.status,'compatible');
 assert.equal(assessCrop(reading,crop,{ecMethod:'EC1:5',geoSelection:{confirmed:false,soil:fixture}}).status,'incomplete');
});

test('API geográfica valida parámetros, aísla resultados, cachea y genera PNG con no-data transparente',async t=>{
 let requests=0,reads=0,noData=false,fail=false;
 const http=async(url)=>{requests++;assert.equal(new URL(url).hostname,'photon.komoot.io');return new Response(JSON.stringify({features:[{properties:{name:'Lima',country:'Perú',countrycode:'PE',osm_type:'N',osm_id:1},geometry:{coordinates:[-77.03,-12.05]}},{properties:{countrycode:'US'},geometry:{coordinates:[-77,38]}}]}),{headers:{'Content-Type':'application/json'}});};
 const raster={async read(depth,bounds,size=1){reads++;if(fail)throw Error('failed remote data');return {values:size===1?[noData?255:6]:[6,255,7,0],width:size===1?1:2,height:size===1?1:2,pixelBounds:fixture.pixelBounds};}};
 const app=await createApplication({environment:'test',port:0,supabaseUrl:undefined,supabasePublishableKey:undefined},http,raster);t.after(()=>app.close());await app.listen(0,'127.0.0.1');const base=await app.getUrl();
 const get=path=>fetch(base+'/api/geo/'+path);
 assert.equal((await get('soil-context?lat=NaN&lon=-77')).status,400);
 assert.equal((await get('soil-context?lat=-12&lon=-77&depth=15')).status,400);
 assert.equal((await get('soil-context?lat=40&lon=-77')).status,400);
 assert.equal((await get('soil-context?lat=&lon=')).status,400);
 const first=await(await get('soil-context?lat=-12&lon=-77&depth=10')).json();assert.equal(first.texture.code,6);assert.equal(first.kind,'map-estimate');
 await get('soil-context?lat=-12&lon=-77&depth=10');assert.equal(reads,1);
 noData=true;assert.equal((await(await get('soil-context?lat=-13&lon=-76')).json()).status,'no-data');noData=false;
 assert.equal((await get('places?q=Li')).status,400);
 const places=await(await get('places?q=Lima')).json();assert.equal(places.results.length,1);assert.equal(places.results[0].lat,-12.05);
 await get('places?q=Lima');assert.equal(requests,1);assert.equal((await get('places?q=Cusco')).status,429);
 const image=await get('soil-overlay?west=-77.1&south=-12.1&east=-77&north=-12&depth=10');assert.equal(image.status,200);assert.match(image.headers.get('content-type'),/image\/png/);assert.equal(image.headers.get('x-raster-bounds'),fixture.pixelBounds.join(','));
 const png=PNG.sync.read(Buffer.from(await image.arrayBuffer()));assert.equal(png.data[3],180);assert.equal(png.data[7],0);assert.equal(png.data[15],0);
 assert.equal((await get('soil-overlay?west=-80&south=-15&east=-70&north=-10')).status,400);
 fail=true;const failure=await get('soil-context?lat=-14&lon=-75');assert.equal(failure.status,503);assert.doesNotMatch(await failure.text(),/failed remote data/);
});
