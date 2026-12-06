import {readFile} from 'node:fs/promises';
const {crops}=JSON.parse(await readFile(new URL('../data/crop-criteria.json',import.meta.url),'utf8'));
if(crops.length!==150)throw Error('Expected 150 crops');
const json=JSON.stringify(crops);if(json.includes('$catalog$'))throw Error('Unsafe delimiter');
process.stdout.write(`insert into public.crop_criteria(crop_id,criteria) select (v->>'id')::integer,v from jsonb_array_elements($catalog$${json}$catalog$::jsonb) v on conflict(crop_id) do update set criteria=excluded.criteria,active=true,updated_at=now();`);
