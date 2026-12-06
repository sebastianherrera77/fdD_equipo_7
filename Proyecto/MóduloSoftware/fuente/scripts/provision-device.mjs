import {randomBytes,createHash} from 'node:crypto';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
const directory=new URL('../firmware/allpatech/',import.meta.url);
const target=new URL('secrets.h',directory);
let token;
try{const existing=await readFile(target,'utf8');token=existing.match(/DEVICE_TOKEN = "([a-f0-9]{64})"/)?.[1];if(!token)throw Error('Existing secrets.h does not contain a device token; refusing to overwrite.');}
catch(error){if(error.code!=='ENOENT')throw error;token=randomBytes(32).toString('hex');await mkdir(directory,{recursive:true});const example=await readFile(new URL('secrets.example.h',directory),'utf8');await writeFile(target,example.replace('DEVICE_TOKEN = ""',`DEVICE_TOKEN = "${token}"`),{flag:'wx'});}
const hash=createHash('sha256').update(token).digest('hex');
const sql=`begin;
insert into public.devices(serial_number,label) values('D4E9F4E7F0C8','AllpaTech · ESP32 principal') on conflict(serial_number) do nothing;
insert into private.device_credentials(device_id,token_hash) select id,'${hash}' from public.devices where serial_number='D4E9F4E7F0C8' on conflict(device_id) do update set token_hash=excluded.token_hash,revoked=false;
do $provision$ declare dev uuid; owner_id uuid; begin
 select id into dev from public.devices where serial_number='D4E9F4E7F0C8';
 if not exists(select 1 from public.device_assignments where device_id=dev and ended_at is null) then
 if (select count(*) from public.profiles where status='approved')<>1 then raise exception 'Select the approved device owner explicitly';end if;
 select id into owner_id from public.profiles where status='approved';
 insert into public.device_assignments(device_id,user_id) values(dev,owner_id);
 end if;end;$provision$;
commit;`;
await mkdir(new URL('../runtime/',import.meta.url),{recursive:true});
await writeFile(new URL('../runtime/provision-device.sql',import.meta.url),sql);
console.log('Device credential saved locally; SQL generated without exposing the token.');
