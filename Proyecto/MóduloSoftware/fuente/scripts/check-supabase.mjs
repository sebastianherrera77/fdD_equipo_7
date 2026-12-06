import {createApplication} from '../backend/dist/application.js';
import {SupabaseService} from '../backend/dist/supabase/supabase.service.js';
let app;
try{
 app=await createApplication({environment:'test'});
 const result=await app.get(SupabaseService).check();
 console.log(JSON.stringify(result,null,2));
 if(result.status!=='connected')process.exitCode=1;
}catch{console.error('No se pudo comprobar la conexión. Revisa las variables de .env y el acceso de red. No compartas sus valores.');process.exitCode=1;}
finally{await app?.close();}
