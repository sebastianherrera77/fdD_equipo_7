// Public OpenLandMap collection and OGC style verified 2026-12-02.
// Taxonomic orders are distinct from the USDA particle-size texture classes.
export const soilTypesSource={
 collection:'e3293f02-7834-4e4d-9c42-e100f41b5816',
 url:'https://openlandmap.org',license:'CC BY 4.0',resolutionM:30,
 cog:'https://ceph.opengeohub.org/arco/soildb/soildbst_ensemble_c_30m_sg_20000101_20221231_go01_epsg4326_v1.1.0_srl04.tif',
 style:'soil.types_ensemble, OGC style'
};
export const soilOrders=[{name:'Alfisols',color:'#adff2d'},{name:'Andisols',color:'#ff09ff'},{name:'Aridisols',color:'#ffd2b9'},{name:'Entisols',color:'#82ffd2'},{name:'Gelisols',color:'#48d1cc'},{name:'Histosols',color:'#b22927'},{name:'Inceptisols',color:'#7f939e'},{name:'Mollisols',color:'#44d205'},{name:'Oxisols',color:'#fb3806'},{name:'Spodosols',color:'#ddcfda'},{name:'Ultisols',color:'#fbaa11'},{name:'Vertisols',color:'#f1f129'}];
export const soilTypesTiles='https://openlandmap.org/api/v1/rasters/tiles/{z}/{x}/{y}.png?'+new URLSearchParams({cog_url:soilTypesSource.cog,colormap:soilTypesSource.style});
