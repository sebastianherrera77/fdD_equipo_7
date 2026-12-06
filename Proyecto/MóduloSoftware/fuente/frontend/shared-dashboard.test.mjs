import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const source=(await readFile(new URL('./src/shared-dashboard.js',import.meta.url),'utf8')).replace(/^export /gm,'')+'\nglobalThis.api={dashboardFetch,sharedContext,currentSharedRoute,installSharedNavigation};';
function setup({key='a'.repeat(64),status=200}={}){
 const listeners={},location=new URL('http://10.207.173.44:3000/presentation.html#'+key);let requests=0,navigations=0;
 const data={readings:[{ph:7,moisture:40,temperature:24,ec:null,timestamp:'2026-12-03T00:00:00Z',quality:{}}],latest:{ph:7},sampling:{devices:[{id:'device'}],session:null,latestFinalized:null},context:{parcel:'Parcela compartida'},analysis:{results:[],context:{texture:'Loam'}},mode:'read-only'};
 const scope={URL,Response,structuredClone,Date,Error,location,document:{body:{dataset:{sharedDashboard:'true'}},addEventListener:(name,callback)=>{listeners[name]=callback;},querySelector:()=>({focus(){}})},window:{addEventListener:(name,callback)=>{listeners[name]=callback;}},history:{pushState(_state,_title,url){location.href=String(url);}},fetch:async(path,options)=>{requests++;assert.equal(path,'/api/presentation/dashboard');assert.equal(options.headers['X-Presentation-Key'],key);assert.equal(options.credentials,'omit');return new Response(JSON.stringify(data),{status});}};
 vm.createContext(scope);vm.runInContext(source,scope);
 return {api:scope.api,listeners,location,requests:()=>requests,onNavigate:()=>{navigations++;},navigations:()=>navigations};
}
test('shared transport reuses a snapshot and never sends mutations or a visitor analysis context',async()=>{
 const view=setup();
 const responses=await Promise.all([view.api.dashboardFetch('/api/telemetry/history?limit=500'),view.api.dashboardFetch('/api/telemetry/latest'),view.api.dashboardFetch('/api/sampling')]);
 assert.equal(view.requests(),1);assert.ok(responses.every(response=>response.ok));
 const analysis=await(await view.api.dashboardFetch('/api/analysis',{method:'POST',body:JSON.stringify({context:{texture:'Sand'}})})).json();
 assert.equal(analysis.context.texture,'Loam');
 for(const [path,method] of [['/api/sampling/start','POST'],['/api/auth/logout','POST'],['/api/telemetry/history','DELETE'],['https://evil.example/api/telemetry/latest','GET']])assert.equal((await view.api.dashboardFetch(path,{method})).status,403);
 assert.equal(view.requests(),1);
 assert.equal(view.api.sharedContext().parcel,'Parcela compartida');
});
test('all shared navigation preserves the capability while changing only the view',()=>{
 const view=setup();view.api.installSharedNavigation(view.onNavigate);
 for(const route of ['dashboard','sensors','location','diagnosis','history','devices','settings']){
  let prevented=false;view.listeners.click({target:{closest:()=>({getAttribute:()=> '#'+route})},preventDefault(){prevented=true;}});
  assert.equal(prevented,true);assert.equal(view.location.hash,'#'+'a'.repeat(64));assert.equal(view.api.currentSharedRoute(),route);
 }
 assert.equal(view.navigations(),7);
});
test('invalid or unavailable shared links expose no prior context',async()=>{
 const absent=setup({key:'invalid'});await assert.rejects(absent.api.dashboardFetch('/api/telemetry/latest'),error=>error.status===404);assert.equal(absent.requests(),0);
 const expired=setup({status:404});await assert.rejects(expired.api.dashboardFetch('/api/telemetry/latest'),error=>error.status===404);assert.equal(Object.keys(expired.api.sharedContext()).length,0);
});
