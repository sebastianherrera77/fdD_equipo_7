export interface SoilClass {code:number;name:string;color:string;}
export interface SoilSource {id:string;name:string;version:string;resolutionM:number;period:string;license:string;url:string;}
export interface SoilContext {status:'estimated'|'no-data';kind:'map-estimate';lat:number;lon:number;depthCm:number;texture:SoilClass|null;source:SoilSource;queriedAt:string;pixelBounds:[number,number,number,number];}
export interface GeoSelection {confirmed:boolean;label:string;selectedAt:string;soil:SoilContext;}
export const soilDepths:number[];
export const soilClasses:SoilClass[];
export const soilSource:SoilSource;
export function validCoordinates(lat:unknown,lon:unknown):boolean;
export function validSoilContext(value:unknown):value is SoilContext;
export function effectiveTexture(context?:{texture?:string;geoSelection?:GeoSelection}):{value:string;origin:'manual'|'map'|'missing'};
