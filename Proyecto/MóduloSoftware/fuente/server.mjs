// Conserva node server.mjs y el factory anterior para consumidores del prototipo.
export {createAppServer} from './legacy/server.mjs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const {bootstrap}=await import('./backend/dist/main.js');
 await bootstrap();
}
