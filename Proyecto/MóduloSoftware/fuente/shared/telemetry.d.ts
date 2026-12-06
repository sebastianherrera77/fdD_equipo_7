export function validTelemetry(r:unknown):r is {ph:number|null;moisture:number|null;temperature:number|null;ec:number|null;quality:Record<string,unknown>};
export function readingUnit(r:any,key:string):string;
export function readingState(r:any,key:string):string;
