import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createApplication} from './backend/dist/application.js';

test('catálogo estructurado: sesión, aprobación, paginación y umbrales sin conversión',async t=>{
 let status='approved',failure='',queries=0;
 const draft={id:1,nombre_comun:'Prueba',nombre_cientifico:'Especie de prueba',zona_agroecologica:null,estado_catalogo:'borrador',analisis_habilitado:false,
  requerimientos:[{cultivo_id:1,parametro:'conductividad_electrica',tipo_limite:'umbral_rendimiento',valor_min:null,valor_max:1.5,unidad:'dS/m',metodo:'ECe',medio:'extracto_saturacion',periodo:null,estado_dato:'estructurado',comparacion_habilitada:false,contexto:'Umbral, no óptimo.'}],texturas:[],revision_pendiente:[{cultivo_id:1,parametro:'conductividad_electrica',motivo:'Confirmar método.',contexto:null}]};
 const published={...draft,id:2,nombre_comun:'Publicado',estado_catalogo:'publicado',analisis_habilitado:true,requerimientos:[],revision_pendiente:[]};
 const json=(body,code=200)=>new Response(JSON.stringify(body),{status:code,headers:{'Content-Type':'application/json'}});
 const http=async(url,options)=>{
  const u=new URL(url),token=options.headers.Authorization;
  assert.equal(options.headers.apikey,'sb_publishable_test');
  if(!['Bearer admin-session','Bearer user-session'].includes(token))return json({},401);
  const admin=token==='Bearer admin-session';
  if(u.pathname==='/auth/v1/user')return json({id:admin?'admin':'user',email:'example@example.com',email_confirmed_at:'2026-01-01'});
  if(u.pathname==='/rest/v1/profiles')return json([{id:admin?'admin':'user',display_name:'Prueba',status}]);
  assert.equal(u.pathname,'/rest/v1/cultivos');queries++;
  assert.equal(options.redirect,'error');assert.equal(u.searchParams.get('order'),'id.asc');
  assert.match(u.searchParams.get('select'),/requerimientos\(/);assert.match(u.searchParams.get('select'),/revision_pendiente\(/);
  assert.equal(u.searchParams.has('user_id'),false);assert.equal(u.searchParams.has('scope'),false);
  if(failure==='network')throw Error('secret transport detail');
  if(failure==='denied')return json({message:'secret database detail'},403);
  if(failure==='malformed')return json([{...draft,requerimientos:[{...draft.requerimientos[0],valor_min:'inventado'}]}]);
  // Simula únicamente la respuesta de RLS; no sustituye las pruebas reales de FD7.
  const visible=admin?[draft,published]:[published];
  return json(visible.slice(Number(u.searchParams.get('offset')),Number(u.searchParams.get('offset'))+Number(u.searchParams.get('limit'))));
 };
 const app=await createApplication({environment:'test',port:0,appUrl:'http://localhost:3000',supabaseUrl:'https://example.supabase.co',supabasePublishableKey:'sb_publishable_test',catalogFile:'archivo-local-inexistente'},http);
 t.after(()=>app.close());await app.listen(0,'127.0.0.1');const base=await app.getUrl();
 const get=(path,session='admin-session')=>fetch(base+path,{headers:session?{Cookie:'allpatech_access='+session}:{}});
 assert.equal((await get('/api/catalog','')).status,401);
 assert.equal((await get('/api/catalog','forged')).status,401);
 for(const s of ['pending','suspended']){status=s;assert.equal((await get('/api/catalog')).status,403);}
 assert.equal(queries,0);status='approved';
 const response=await get('/api/catalog?limit=1&scope=admin&user_id=someone'),data=await response.json();
 assert.equal(response.status,200);assert.match(response.headers.get('cache-control'),/no-store/);
 assert.equal(data.version,3);assert.equal(data.automaticAnalysisEnabled,false);assert.equal(data.crops[0].estado_catalogo,'borrador');
 assert.equal(data.crops[0].requerimientos[0].valor_min,null);assert.equal(data.crops[0].requerimientos[0].valor_max,1.5);
 assert.equal(data.crops[0].requerimientos[0].comparacion_habilitada,false);assert.equal(data.pagination.hasMore,true);
 assert.doesNotMatch(JSON.stringify(data),/admin-session|sb_publishable|ranges/);
 const second=await (await get('/api/catalog?limit=1&offset=1')).json();assert.equal(second.crops[0].id,2);assert.equal(second.pagination.hasMore,false);
 const user=await (await get('/api/catalog','user-session')).json();assert.deepEqual(user.crops.map(c=>c.id),[2]);
 for(const q of ['limit=0','limit=201','limit=1.5','offset=-1','offset=1000001','limit=1&limit=2'])assert.equal((await get('/api/catalog?'+q)).status,400);
 assert.deepEqual((await (await get('/api/soils')).json()).crops,[]);
 for(const mode of ['denied','malformed','network']){failure=mode;const r=await get('/api/catalog');assert.equal(r.status,503);assert.doesNotMatch(await r.text(),/secret|inventado/);}
});
