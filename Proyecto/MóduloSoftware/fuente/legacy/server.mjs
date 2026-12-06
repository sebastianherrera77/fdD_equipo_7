import http from 'node:http';
import {readFile,appendFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {createReadStream} from 'node:fs';
import {createInterface} from 'node:readline';
import {validateReading,validateDatabase} from '../shared/domain.js';
import {validateCropCatalog} from '../shared/model.js';
const root=fileURLToPath(new URL('../',import.meta.url));
const json=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
export function createAppServer({runtimeDirectory=path.join(root,'runtime'),catalogFile=path.join(root,'data/soils.json'),deviceToken=process.env.DEVICE_TOKEN}={}){
let latest=null;
return http.createServer(async(req,res)=>{try{const url=new URL(req.url,'http://localhost');const pathname=url.pathname;
if(pathname==='/api/readings'&&req.method==='POST'){
 if(deviceToken&&req.headers.authorization!==`Bearer ${deviceToken}`)return json(res,401,{error:'Token inválido'});
 let text='';for await(const part of req){text+=part;if(text.length>4096)return json(res,413,{error:'Cuerpo demasiado grande'});}
 let input;try{input=JSON.parse(text);}catch{return json(res,400,{error:'JSON inválido'});}
 if(!validateReading(input))return json(res,400,{error:'Se requieren números: ph 0–14, moisture 0–100 %, temperature −40–125 °C, ec 0–100 mS/cm.'});
 const reading={ph:input.ph,moisture:input.moisture,temperature:input.temperature,ec:input.ec,timestamp:new Date().toISOString()};
 await mkdir(runtimeDirectory,{recursive:true});await appendFile(path.join(runtimeDirectory,'readings.ndjson'),JSON.stringify(reading)+'\n');if(!latest||reading.timestamp>=latest.timestamp)latest=reading;return json(res,201,{ok:true,timestamp:reading.timestamp});
}
if(req.method!=='GET')return json(res,405,{error:'Método no permitido'});
if(pathname==='/api/readings/latest')return json(res,latest?200:404,latest||{error:'Sin lecturas en esta ejecución'});
if(pathname==='/api/readings/history'){
 const requested=Number(url.searchParams.get('limit')||100);if(!Number.isInteger(requested)||requested<1||requested>500)return json(res,400,{error:'limit debe ser un entero entre 1 y 500'});
 const readings=[];let seen=0;
 try{const lines=createInterface({input:createReadStream(path.join(runtimeDirectory,'readings.ndjson'),{encoding:'utf8'}),crlfDelay:Infinity});for await(const line of lines){try{const r=JSON.parse(line);if(validateReading(r)&&Number.isFinite(Date.parse(r.timestamp))){readings.push(r);seen++;if(readings.length>requested)readings.shift();}}catch{/* Ignorar una línea dañada sin perder las otras lecturas. */}}}catch(error){if(error.code!=='ENOENT')throw error;}
 return json(res,200,{readings,limit:requested,truncated:seen>requested});
}
if(pathname==='/api/soils'){const db=JSON.parse(await readFile(catalogFile,'utf8'));if(!validateDatabase(db)&&!validateCropCatalog(db))return json(res,500,{error:'Base de suelos inválida'});return json(res,200,db);}
const publicRoot=path.join(root,'dist');const file=path.resolve(publicRoot,'.'+decodeURIComponent(pathname==='/'?'/index.html':pathname));if(!file.startsWith(publicRoot+path.sep))return json(res,403,{error:'Acceso denegado'});
let data;try{data=await readFile(file);}catch{return json(res,404,{error:'No encontrado'});}
res.writeHead(200,{'Content-Type':({'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'})[path.extname(file)]||'application/octet-stream','X-Content-Type-Options':'nosniff'});res.end(data);
}catch{json(res,500,{error:'Error interno del servidor'});}});
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const port=Number(process.env.PORT||3000);createAppServer().listen(port,'0.0.0.0',()=>console.log(`AllpaTech: http://localhost:${port}`));
}
