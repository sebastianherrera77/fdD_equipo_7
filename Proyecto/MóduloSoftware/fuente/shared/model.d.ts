import type { SensorKey } from './domain.js';
export interface SensorDefinition {
 key:SensorKey;name:string;short:string;unit:string;color:string;icon:string;decimals:number;scale:[number,number];
}
export const sensors:SensorDefinition[];
export function validateCropCatalog(value:unknown):boolean;
export function validRange(value:unknown,limit:[number,number]):value is [number,number];
