export const isSharedDashboard=document.body.dataset.sharedDashboard==='true';
const key=isSharedDashboard?location.hash.slice(1):'';
const routes=new Set(['dashboard','sensors','location','diagnosis','history','devices','settings']);
let snapshot=null,expires=0,inflight=null;
export function sharedContext(){return structuredClone(snapshot?.context||{});}
export function currentSharedRoute(){const route=new URL(location.href).searchParams.get('view');return routes.has(route)?route:'dashboard';}
export function installSharedNavigation(onNavigate){
 if(!isSharedDashboard)return;
 document.addEventListener('click',event=>{
  const anchor=event.target.closest('a[href^="#"]');if(!anchor)return;
  const route=anchor.getAttribute('href').slice(1);
  if(route==='content'){event.preventDefault();document.querySelector('#content')?.focus();return;}
  if(!routes.has(route))return;
  event.preventDefault();const url=new URL(location.href);url.searchParams.set('view',route);url.hash=key;
  history.pushState(null,'',url);onNavigate();
 },true);
 window.addEventListener('popstate',onNavigate);
}
export async function getSharedSnapshot(signal){
 if(!/^[a-f0-9]{64}$/i.test(key)){const error=Error('El enlace compartido no está disponible.');error.status=404;throw error;}
 if(snapshot&&Date.now()<expires)return snapshot;
 if(!inflight){
  inflight=(async()=>{
   const response=await fetch('/api/presentation/dashboard',{headers:{'X-Presentation-Key':key},credentials:'omit',cache:'no-store',signal});
   if(!response.ok){const error=Error([401,403,404,410].includes(response.status)?'El enlace compartido no está disponible o ha vencido.':'No se pudieron actualizar los datos compartidos.');error.status=response.status;if([401,403,404,410].includes(response.status))snapshot=null;throw error;}
   const data=await response.json();
   if(data.mode!=='read-only'||!Array.isArray(data.readings)||data.readings.length>500||!data.sampling||!data.analysis||!data.context||typeof data.context!=='object')throw Error('Los datos compartidos están incompletos.');
   snapshot=data;expires=Date.now()+3000;return data;
  })().finally(()=>{inflight=null;});
 }
 return inflight;
}
const jsonResponse=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
export async function dashboardFetch(path,options={}){
 if(!isSharedDashboard)return fetch(path,options);
 const url=new URL(path,location.origin),method=(options.method||'GET').toUpperCase();
 if(url.origin!==location.origin)return jsonResponse({error:'Vista de solo lectura.'},403);
 const allowed=method==='GET'&&['/api/telemetry/history','/api/telemetry/latest','/api/sampling'].includes(url.pathname)||method==='POST'&&url.pathname==='/api/analysis';
 if(!allowed)return jsonResponse({error:'Vista de solo lectura.'},403);
 const data=await getSharedSnapshot(options.signal);
 if(url.pathname==='/api/telemetry/history'){
  const limit=Math.min(500,Math.max(1,Number(url.searchParams.get('limit'))||500));
  return jsonResponse({readings:data.readings.slice(-limit),limit,truncated:data.truncated||data.readings.length>limit});
 }
 if(url.pathname==='/api/telemetry/latest')return data.latest?jsonResponse(data.latest):jsonResponse({error:'Todavía no hay mediciones.'},404);
 if(url.pathname==='/api/sampling'){
  const selected=url.searchParams.get('device_id');
  if(selected&&!data.sampling.devices.some(device=>device.id===selected))return jsonResponse({error:'Dispositivo no disponible.'},404);
  return jsonResponse(data.sampling);
 }
 return jsonResponse(data.analysis);
}
