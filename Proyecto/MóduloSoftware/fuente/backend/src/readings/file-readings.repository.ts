import {Inject,Injectable} from '@nestjs/common';
import {mkdir,appendFile} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createInterface} from 'node:readline';
import path from 'node:path';
import {validateReading,type Reading,type StoredReading} from '../../../shared/domain.js';
import {APP_CONFIG,type AppConfiguration} from '../config/configuration.js';
import type {ReadingsRepository,ReadingHistory} from './readings.repository.js';
@Injectable()
export class FileReadingsRepository implements ReadingsRepository {
 private last:StoredReading|null=null;
 private pending:Promise<void>=Promise.resolve();
 constructor(@Inject(APP_CONFIG) private readonly config:AppConfiguration){}
 latest(){return this.last;}
 async append(input:Reading):Promise<StoredReading>{
  let stored:StoredReading;
  const operation=this.pending.then(async()=>{
   stored={ph:input.ph,moisture:input.moisture,temperature:input.temperature,ec:input.ec,timestamp:new Date().toISOString()};
   await mkdir(this.config.runtimeDirectory,{recursive:true});
   await appendFile(path.join(this.config.runtimeDirectory,'readings.ndjson'),JSON.stringify(stored)+'\n');
   this.last=stored;
  });
  this.pending=operation.catch(()=>{});
  await operation;return stored!;
 }
 async history(limit:number):Promise<ReadingHistory>{
  await this.pending;
  const readings:StoredReading[]=[];let seen=0;
  try{
   const lines=createInterface({input:createReadStream(path.join(this.config.runtimeDirectory,'readings.ndjson'),{encoding:'utf8'}),crlfDelay:Infinity});
   for await(const line of lines){
    try{const r:unknown=JSON.parse(line);if(validateReading(r)&&'timestamp' in r&&typeof r.timestamp==='string'&&Number.isFinite(Date.parse(r.timestamp))){readings.push({...r,timestamp:r.timestamp});seen++;if(readings.length>limit)readings.shift();}}catch{/* Un registro corrupto no invalida el historial restante. */}
   }
  }catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
  return {readings,limit,truncated:seen>limit};
 }
}
