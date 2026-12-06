export const soilDepths=[0,10,30,60,100,200];
export const soilClasses=[
 {code:1,name:'Arcilloso',color:'#d5c36b'}, {code:2,name:'Arcillo limoso',color:'#b96947'},
 {code:3,name:'Arcillo arenoso',color:'#9d3706'}, {code:4,name:'Franco arcilloso',color:'#ae868f'},
 {code:5,name:'Franco arcillo limoso',color:'#f86714'}, {code:6,name:'Franco arcillo arenoso',color:'#46d143'},
 {code:7,name:'Franco',color:'#368f20'}, {code:8,name:'Franco limoso',color:'#3e5a14'},
 {code:9,name:'Franco arenoso',color:'#ffd557'}, {code:10,name:'Limoso',color:'#fff72e'},
 {code:11,name:'Areno franco',color:'#ff5a9d'}, {code:12,name:'Arenoso',color:'#ff005b'},
];
export const soilSource={id:'OpenLandMap/SOL/SOL_TEXTURE-CLASS_USDA-TT_M/v02',name:'OpenLandMap · OpenGeoHub / EnvirometriX',version:'v0.2',resolutionM:250,period:'1950–2017',license:'CC-BY-SA-4.0',url:'https://doi.org/10.5281/zenodo.2525817'};
export function validCoordinates(lat,lon){return typeof lat==='number'&&typeof lon==='number'&&Number.isFinite(lat)&&Number.isFinite(lon)&&lat>=-90&&lat<=90&&lon>=-180&&lon<=180;}
export function validSoilContext(result){return result&&validCoordinates(result.lat,result.lon)&&soilDepths.includes(result.depthCm)&&result.source?.id===soilSource.id&&['estimated','no-data'].includes(result.status)&&(result.status==='no-data'?result.texture===null:soilClasses.some(c=>c.code===result.texture?.code&&c.name===result.texture?.name));}
// A reference entered from a soil/lab analysis takes precedence. A map estimate
// only applies after explicit confirmation of the sampling location.
export function effectiveTexture(context={}){
 if(typeof context.texture==='string'&&context.texture.trim())return {value:context.texture.trim(),origin:'manual'};
 const selected=context.geoSelection;
 if(selected?.confirmed&&validSoilContext(selected.soil)&&selected.soil.status==='estimated')return {value:selected.soil.texture.name,origin:'map'};
 return {value:'',origin:'missing'};
}
