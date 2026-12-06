import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createApplication} from './backend/dist/application.js';
test('sesión HttpOnly, aprobación y lecturas privadas sin exponer credenciales',async t=>{
 let status='pending',signup;
 const http=async(url,options)=>{const u=new URL(url);assert.equal(options.headers.apikey,'sb_publishable_test');const json=(body,code=200)=>new Response(JSON.stringify(body),{status:code,headers:{'Content-Type':'application/json'}});
  if(u.pathname.endsWith('/signup')){signup=JSON.parse(options.body);return json({});}
  if(u.pathname.endsWith('/token'))return json({access_token:'test-session',expires_in:3600});
  if(options.headers.Authorization!=='Bearer test-session')return json({},401);
  if(u.pathname.endsWith('/user'))return json({id:'user-a',email:'test@example.com',email_confirmed_at:'2026-01-01'});
  if(u.pathname.endsWith('/profiles')){assert.equal(u.searchParams.get('id'),'eq.user-a');return json([{id:'user-a',display_name:'Prueba',status}]);}
  if(u.pathname.endsWith('/measurements'))return json([{ph:6.5,moisture:40,temperature:24,ec:1,measured_at:'2026-11-12T12:00:00Z'}]);
  if(u.pathname.endsWith('/logout'))return json({});
  throw Error('Ruta inesperada '+u.pathname);
 };
 const app=await createApplication({environment:'test',port:0,appUrl:'http://localhost:3000',allowedOrigins:['http://10.207.173.44:3000'],supabaseUrl:'https://example.supabase.co',supabasePublishableKey:'sb_publishable_test'},http);
 t.after(()=>app.close());await app.listen(0,'127.0.0.1');const base=await app.getUrl();
 const post=(path,body={},cookie='',origin='http://localhost:3000')=>fetch(base+'/api/auth/'+path,{method:'POST',headers:{'Content-Type':'application/json',Origin:origin,Cookie:cookie},body:JSON.stringify(body)});
 assert.equal((await fetch(base+'/api/readings/latest')).status,401);
 assert.equal((await post('login',{},'','https://evil.example')).status,403);
 assert.equal((await post('signup',{email:'invalid',password:'12345678'})).status,400);
 const credentials={email:'test@example.com',password:'example-password'};
 assert.equal((await post('login',credentials,'','http://10.207.173.44:3000')).status,201);
 assert.equal((await post('login',credentials,'','http://10.207.173.44:3001')).status,403);
 assert.equal((await post('login',credentials,'','http://10.207.173.44.evil.example:3000')).status,403);
 assert.equal((await post('login',credentials,'','null')).status,403);
 assert.equal((await post('signup',{...credentials,display_name:'Prueba',status:'approved',role:'admin'})).status,201);
 assert.deepEqual(signup,{...credentials,data:{display_name:'Prueba'}});
 const login=await post('login',credentials),header=login.headers.get('set-cookie');assert.equal(login.status,201);assert.match(header,/HttpOnly/);assert.match(header,/SameSite=Lax/);assert.doesNotMatch(await login.text(),/test-session/);const cookie=header.split(';')[0];
 const get=path=>fetch(base+path,{headers:{Cookie:cookie}});
 assert.equal((await (await get('/api/auth/me')).json()).profile.status,'pending');
 assert.equal((await get('/api/readings/latest')).status,403);
 status='approved';const reading=await get('/api/readings/latest?user_id=another-user');assert.equal(reading.status,200);assert.equal((await reading.json()).ph,6.5);
 const history=await (await get('/api/readings/history?limit=2')).json();assert.equal(history.readings.length,1);
 status='suspended';assert.equal((await get('/api/readings/latest')).status,403);
 assert.equal((await fetch(base+'/api/auth/me',{headers:{Cookie:'allpatech_access=forged'}})).status,401);
 const logout=await post('logout',{},cookie);assert.equal(logout.status,201);assert.match(logout.headers.get('set-cookie'),/Expires=Thu, 01 Jan 1970/);
});
