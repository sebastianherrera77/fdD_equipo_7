import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SupabaseService} from './backend/dist/supabase/supabase.service.js';
import {resolveConfiguration,validateEnvironment} from './backend/dist/config/configuration.js';
const config=()=>resolveConfiguration({SUPABASE_URL:'https://example.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_testonly'});
test('Supabase valida la pareja de variables y rechaza secretos y destinos ajenos',()=>{
 assert.throws(()=>validateEnvironment({SUPABASE_URL:'https://example.supabase.co'}),/juntas/);
 assert.throws(()=>validateEnvironment({SUPABASE_URL:'https://example.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_secret_nunca'}),/publicable/);
 assert.throws(()=>validateEnvironment({SUPABASE_URL:'http://localhost:3000',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test'}),/HTTPS/);
});
test('comprobación de solo lectura, sin filtrar credenciales y con caché',async()=>{
 let calls=0;
 const service=new SupabaseService(config(),async(url,options)=>{calls++;assert.equal(url.pathname,'/auth/v1/settings');assert.equal(options.headers.apikey,'sb_publishable_testonly');assert.equal(options.method,undefined);return new Response(JSON.stringify({external:{email:true}}),{status:200});});
 const [a,b]=await Promise.all([service.check(),service.check()]);assert.equal(a.status,'connected');assert.deepEqual(a,b);await service.check();assert.equal(calls,1);assert.equal(a.databaseWritesVerified,false);assert.equal(a.storage,'supabase');assert.equal(JSON.stringify(a).includes('testonly'),false);
});
test('distingue ausencia de configuración, clave rechazada y caída de red',async()=>{
 assert.equal((await new SupabaseService(resolveConfiguration({}),()=>{throw Error('No debería hacer peticiones');}).check()).status,'not-configured');
 assert.equal((await new SupabaseService(config(),async()=>new Response('',{status:401})).check()).status,'rejected');
 assert.equal((await new SupabaseService(config(),async()=>{throw Error('detalle privado');}).check()).status,'unavailable');
 assert.equal((await new SupabaseService(config(),async()=>new Response('{}',{status:200})).check()).status,'unavailable');
});
