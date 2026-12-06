export interface Reading {ph:number;moisture:number;temperature:number;ec:number;}
export interface StoredReading extends Reading {timestamp:string;}
export type SensorKey=keyof Reading;
export interface Soil {id:string;name:string;ranges:Record<SensorKey,[number,number]>;crops:string[];recommendations:string[];}
export interface SoilDatabase {version:1;soils:Soil[];}
export const limits:Record<SensorKey,[number,number]>;
export function validateReading(value:unknown):value is Reading;
export function validateDatabase(value:unknown):value is SoilDatabase;
export function classify(reading:Reading,db:SoilDatabase):Soil[];
