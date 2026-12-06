import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {createApplication} from './application.js';
import {APP_CONFIG,type AppConfiguration} from './config/configuration.js';
export async function bootstrap(){
 const app=await createApplication();const config=app.get<AppConfiguration>(APP_CONFIG);
 await app.listen(config.port,config.host);
 console.log(`AllpaTech: http://localhost:${config.port}`);
 console.log(config.supabaseUrl?'Acceso aprobado · telemetría de dispositivos y catálogo en Supabase.':'Modo local · sin autenticación de usuarios configurada.');
 return app;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))bootstrap().catch(()=>{console.error('No se pudo iniciar AllpaTech. Revisa la configuración y el puerto.');process.exitCode=1;});
