import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {soilClasses,soilDepths,soilSource,validSoilContext,effectiveTexture} from '../../shared/geo.js';
import {escape as esc} from './ui.js';
import {soilOrders,soilTypesSource,soilTypesTiles} from './soil-types.js';

export function geoSummary(context){const selected=context.geoSelection,texture=effectiveTexture(context);return `<section class="panel geo-summary"><div><span class="eyebrow">CONTEXTO GEOGRÁFICO · NO ES UN SENSOR</span><h2>${selected?.confirmed&&validSoilContext(selected.soil)?esc(selected.label):'Ubica el origen de tu muestra'}</h2><p>${texture.origin==='map'?`Textura estimada: <strong>${esc(texture.value)}</strong> · ${selected.soil.depthCm} cm · resolución aprox. 250 m`:texture.origin==='manual'?`Textura de referencia manual: <strong>${esc(texture.value)}</strong>`:'Selecciona una ubicación para consultar la textura estimada por OpenLandMap.'}</p></div><a class="geo-link" href="#location">${selected?'Revisar ubicación':'Seleccionar en el mapa'} →</a></section>`;}
export function locationView(context){return `<div id="geo-workspace">
 <div class="panel geo-searchbar"><label for="geo-search">Ubicación</label><input id="geo-search" aria-label="Buscar localidad en Perú" placeholder="Buscar localidad en Perú" maxlength="120" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="geo-results"><div id="geo-search-status" role="status"></div><div id="geo-results" role="listbox" aria-label="Lugares encontrados"></div></div><div class="geo-layout"><section class="panel geo-map-panel"><div class="geo-map-toolbar"><h2>OpenLandMap / Perú</h2><select id="geo-layer" aria-label="Capa de suelo"><option value="types">Tipos de suelo</option><option value="texture">Textura USDA</option><option value="none">Sin capa</option></select></div><div id="soil-map" aria-label="Mapa de muestreo, Enter selecciona el centro" tabindex="0"></div><div class="geo-layer-tools"><div><label for="geo-basemap">Mapa base</label><select id="geo-basemap"><option value="topo">Topográfico</option><option value="streets">Calles</option></select></div><div><label for="geo-opacity">Opacidad de suelo</label><input id="geo-opacity" type="range" min="0" max="100" value="75"></div></div><p id="geo-layer-status" role="status">Cargando capa…</p><details class="geo-legend" open><summary id="geo-legend-title">Órdenes de suelo USDA</summary><div id="geo-legend-entries" class="geo-legend-grid">${soilOrders.map(c=>`<span><i style="background:${c.color}"></i>${esc(c.name)}</span>`).join('')}</div></details></section>
 <aside class="geo-controls panel panel-pad"><h2>Punto de muestreo</h2>
 <label class="geo-label" for="geo-depth">Profundidad de textura</label><select id="geo-depth">${soilDepths.map(d=>`<option value="${d}" ${d===(context.geoSelection?.soil?.depthCm??10)?'selected':''}>${d} cm</option>`).join('')}</select>
 <details class="geo-coordinate-fields"><summary>Ingresar coordenadas</summary><form id="geo-coordinates"><label>Latitud<input name="lat" type="number" step="any" min="-18.5" max="0.2" required></label><label>Longitud<input name="lon" type="number" step="any" min="-81.5" max="-68.5" required></label><button type="submit">Consultar punto</button></form></details>
 <div id="geo-result" aria-live="polite">Sin punto seleccionado</div><button id="geo-confirm" class="primary" disabled>Guardar ubicación</button><button id="geo-clear">Quitar ubicación</button><p id="geo-save-status" role="status">${context.geoSelection?'Ubicación guardada':''}</p>
 <p class="geo-credits"><a href="${soilTypesSource.url}" target="_blank" rel="noopener noreferrer">OpenLandMap / OpenGeoHub</a><br>Tipos: CC BY 4.0 · 30 m. <a href="${soilSource.url}" target="_blank" rel="noopener noreferrer">Textura: CC BY-SA 4.0 · 250 m</a>.<br><a href="https://opentopomap.org" target="_blank" rel="noopener noreferrer">© OpenTopoMap</a> (CC-BY-SA) / SRTM / <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a>.<br>Búsqueda: <a href="https://photon.komoot.io/" target="_blank" rel="noopener noreferrer">Photon / komoot</a>.</p></aside></div></div>`;}

export function mountLocation({getContext,onSave,notify,readOnly=false}){
 const root=document.querySelector('#geo-workspace');if(!root)return ()=>{};
 const $=selector=>root.querySelector(selector);
 const initial=getContext().geoSelection;
 let disposed=false,selected=null,marker=null,overlay=null,overlayUrl=null,typeTiles=null,typeError=false,pointEpoch=0,overlayEpoch=0,searchEpoch=0,searchTimer,overlayTimer,searchController,pointController,overlayController;
 const eventController=new AbortController(),signal=eventController.signal;
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 const map=L.map('soil-map',{center:initial?.soil?[initial.soil.lat,initial.soil.lon]:[-11,-75.6],zoom:initial?.soil?12:5,minZoom:4,maxZoom:18,maxBounds:[[-20,-83],[2,-67]],scrollWheelZoom:false,zoomAnimation:!reduced,fadeAnimation:!reduced});
 const streets=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© OpenStreetMap',maxZoom:19,keepBuffer:1,updateWhenIdle:true});
 const topo=L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',{attribution:'© OpenTopoMap / SRTM / OpenStreetMap',maxZoom:18,maxNativeZoom:17,keepBuffer:1,updateWhenIdle:true}).addTo(map);
 map.attributionControl.addAttribution('<a href="https://doi.org/10.5281/zenodo.2525817">OpenLandMap · CC BY-SA 4.0</a>');
 const json=async(url,controller)=>{const r=await fetch(url,{signal:controller.signal,cache:'no-store'}),j=await r.json();if(!r.ok)throw Error(j.error||'No se pudo completar la consulta.');return j;};
 const pointLabel=(lat,lon)=>`Punto ${lat.toFixed(5)}, ${lon.toFixed(5)}`;
 const resultHtml=soil=>`<span class="geo-result-label">Textura estimada del punto</span><h3>${soil.status==='estimated'?esc(soil.texture.name):'Sin datos de textura'}</h3><p>${soil.lat.toFixed(5)}, ${soil.lon.toFixed(5)}<br>${soil.depthCm} cm de profundidad · 250 m<br>OpenLandMap v0.2</p>`;
 async function selectPoint(lat,lon,label=pointLabel(lat,lon),zoom=false){
  const epoch=++pointEpoch;pointController?.abort();pointController=new AbortController();selected=null;$('#geo-confirm').disabled=true;$('#geo-result').textContent='Consultando la celda de suelo…';
  if(marker)marker.setLatLng([lat,lon]);else marker=L.circleMarker([lat,lon],{radius:8,color:'#143426',weight:3,fillColor:'#f5fff1',fillOpacity:1,className:'map-selection-marker'}).addTo(map);
  marker.getElement()?.classList.remove('map-selection-ring');requestAnimationFrame(()=>marker?.getElement()?.classList.add('map-selection-ring'));
  if(zoom)map.flyTo([lat,lon],12,{animate:!reduced,duration:1.2});$('#geo-coordinates').elements.lat.value=lat.toFixed(6);$('#geo-coordinates').elements.lon.value=lon.toFixed(6);
  try{const soil=await json(`/api/geo/soil-context?${new URLSearchParams({lat:String(lat),lon:String(lon),depth:$('#geo-depth').value})}`,pointController);if(disposed||epoch!==pointEpoch)return;if(!validSoilContext(soil))throw Error('La respuesta del mapa no es válida.');selected={label,soil};$('#geo-result').innerHTML=resultHtml(soil);$('#geo-confirm').disabled=readOnly;}
  catch(error){if(disposed||epoch!==pointEpoch||error.name==='AbortError')return;$('#geo-result').textContent=error.message;}
 }
 async function updateOverlay(){
  const epoch=++overlayEpoch;overlayController?.abort();
  if(overlay){map.removeLayer(overlay);overlay=null;}if(overlayUrl){URL.revokeObjectURL(overlayUrl);overlayUrl=null;}
  const layer=$('#geo-layer').value;
  if(layer==='types'){
   if(!typeTiles){typeTiles=L.tileLayer(soilTypesTiles,{opacity:Number($('#geo-opacity').value)/100,maxZoom:18,maxNativeZoom:16,keepBuffer:0,updateWhenIdle:true,attribution:'OpenLandMap / OpenGeoHub · CC BY 4.0'});typeTiles.on('loading',()=>{if(!disposed&&$('#geo-layer').value==='types'){typeError=false;$('#geo-layer-status').textContent='Cargando tipos de suelo…';}});typeTiles.on('tileerror',()=>{typeError=true;if(!disposed&&$('#geo-layer').value==='types')$('#geo-layer-status').textContent='La capa de tipos de suelo no está disponible.';});typeTiles.on('load',()=>{if(!disposed&&$('#geo-layer').value==='types'&&!typeError)$('#geo-layer-status').textContent='Tipos de suelo · órdenes USDA · 30 m';});}
   if(!map.hasLayer(typeTiles))typeTiles.addTo(map);return;
  }
  if(typeTiles&&map.hasLayer(typeTiles))map.removeLayer(typeTiles);
  if(layer==='none'){$('#geo-layer-status').textContent='Mapa base';return;}
  if(map.getZoom()<10){$('#geo-layer-status').textContent='Textura USDA · disponible desde zoom 10';return;}
  const b=map.getBounds(),west=Math.max(-81.5,b.getWest()),south=Math.max(-18.5,b.getSouth()),east=Math.min(-68.5,b.getEast()),north=Math.min(.2,b.getNorth());
  if(west>=east||south>=north)return;overlayController=new AbortController();$('#geo-layer-status').textContent='Cargando textura de OpenLandMap…';
  try{const r=await fetch(`/api/geo/soil-overlay?${new URLSearchParams({west:String(west),south:String(south),east:String(east),north:String(north),depth:$('#geo-depth').value})}`,{signal:overlayController.signal});if(!r.ok){const j=await r.json();throw Error(j.error||'No se pudo mostrar la capa.');}const blob=await r.blob(),bounds=r.headers.get('X-Raster-Bounds')?.split(',').map(Number);if(disposed||epoch!==overlayEpoch)return;if(!bounds||bounds.length!==4||!bounds.every(Number.isFinite))throw Error('Extensión de la capa inválida.');overlayUrl=URL.createObjectURL(blob);overlay=L.imageOverlay(overlayUrl,[[bounds[1],bounds[0]],[bounds[3],bounds[2]]],{opacity:Number($('#geo-opacity').value)/100,interactive:false}).addTo(map);$('#geo-layer-status').textContent='Textura estimada · USDA · 250 m';}
  catch(error){if(!disposed&&epoch===overlayEpoch&&error.name!=='AbortError')$('#geo-layer-status').textContent=error.message;}
 }
 const scheduleOverlay=()=>{clearTimeout(overlayTimer);overlayController?.abort();overlayEpoch++;overlayTimer=setTimeout(updateOverlay,700);};
 map.on('moveend',scheduleOverlay);map.on('click',e=>selectPoint(e.latlng.lat,e.latlng.lng));
 $('#soil-map').addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target===$('#soil-map')){const p=map.getCenter();selectPoint(p.lat,p.lng);}}, {signal});
 $('#geo-layer').addEventListener('change',()=>{const types=$('#geo-layer').value==='types';$('#geo-legend-title').textContent=types?'Órdenes de suelo USDA':'Textura USDA';$('#geo-legend-entries').innerHTML=(types?soilOrders:soilClasses).map(c=>`<span><i style="background:${c.color}"></i>${esc(c.name)}</span>`).join('');scheduleOverlay();},{signal});
 $('#geo-basemap').addEventListener('change',()=>{const isTopo=$('#geo-basemap').value==='topo';map.removeLayer(isTopo?streets:topo);(isTopo?topo:streets).addTo(map).bringToBack();},{signal});
 $('#geo-opacity').addEventListener('input',()=>{const opacity=Number($('#geo-opacity').value)/100;overlay?.setOpacity(opacity);typeTiles?.setOpacity(opacity);},{signal});
 $('#geo-depth').addEventListener('change',()=>{const p=marker?.getLatLng();if(p)selectPoint(p.lat,p.lng,selected?.label);scheduleOverlay();},{signal});
 $('#geo-coordinates').addEventListener('submit',e=>{e.preventDefault();const data=new FormData(e.target);selectPoint(Number(data.get('lat')),Number(data.get('lon')),undefined,true);},{signal});
 $('#geo-search').addEventListener('input',()=>{
  clearTimeout(searchTimer);searchController?.abort();const epoch=++searchEpoch,q=$('#geo-search').value.trim();$('#geo-results').replaceChildren();$('#geo-search').setAttribute('aria-expanded','false');if(q.length<3){$('#geo-search-status').textContent='';return;}
  searchTimer=setTimeout(async()=>{searchController=new AbortController();$('#geo-search-status').textContent='Buscando…';try{const data=await json(`/api/geo/places?${new URLSearchParams({q})}`,searchController);if(disposed||epoch!==searchEpoch)return;$('#geo-search-status').textContent=data.results.length?'':'Sin resultados';
    $('#geo-results').innerHTML=data.results.map((p,i)=>`<button type="button" role="option" aria-selected="false" data-place="${i}">${esc(p.label)}</button>`).join('');$('#geo-search').setAttribute('aria-expanded',String(data.results.length>0));$('#geo-results').querySelectorAll('button').forEach((button,i)=>button.addEventListener('click',()=>{const p=data.results[i];$('#geo-search').value=p.label;$('#geo-results').replaceChildren();$('#geo-search').setAttribute('aria-expanded','false');selectPoint(p.lat,p.lon,p.label,true);},{signal}));
   }catch(error){if(!disposed&&epoch===searchEpoch&&error.name!=='AbortError')$('#geo-search-status').textContent=error.message;}},650);
 },{signal});
 root.addEventListener('keydown',e=>{if(e.key==='Escape'){$('#geo-results').replaceChildren();$('#geo-search').setAttribute('aria-expanded','false');}if(['ArrowDown','ArrowUp'].includes(e.key)&&e.target.closest('#geo-results,#geo-search')){const items=[...$('#geo-results').querySelectorAll('button')];if(items.length){e.preventDefault();const current=items.indexOf(document.activeElement),next=(current+(e.key==='ArrowDown'?1:-1)+items.length)%items.length;items[next].focus();}}},{signal});
 $('#geo-confirm').addEventListener('click',()=>{if(readOnly||!selected)return;const context={...getContext(),geoSelection:{...selected,confirmed:true,selectedAt:new Date().toISOString()}};if(onSave(context)){$('#geo-save-status').textContent='Ubicación guardada';notify('Ubicación guardada.');}},{signal});
 $('#geo-clear').addEventListener('click',()=>{if(readOnly)return;const context={...getContext()};delete context.geoSelection;if(onSave(context)){$('#geo-save-status').textContent='';notify('Ubicación eliminada.');}},{signal});
 if(initial?.soil&&validSoilContext(initial.soil)){selected={label:initial.label,soil:initial.soil};marker=L.circleMarker([initial.soil.lat,initial.soil.lon],{radius:9,color:'#153e2a',weight:3,fillColor:'#fff',fillOpacity:1}).addTo(map);$('#geo-result').innerHTML=resultHtml(initial.soil);$('#geo-confirm').disabled=readOnly;}
 if(readOnly){$('#geo-confirm').disabled=true;$('#geo-confirm').title='Solo lectura';$('#geo-clear').disabled=true;$('#geo-clear').title='Solo lectura';}
 scheduleOverlay();
 return ()=>{disposed=true;eventController.abort();clearTimeout(searchTimer);clearTimeout(overlayTimer);searchController?.abort();pointController?.abort();overlayController?.abort();if(overlayUrl)URL.revokeObjectURL(overlayUrl);map.remove();};
}
