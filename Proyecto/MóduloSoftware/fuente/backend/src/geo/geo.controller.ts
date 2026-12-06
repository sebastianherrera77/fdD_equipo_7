import {Controller,Get,Query,Res} from '@nestjs/common';
import type {Response} from 'express';
import {soilClasses,soilDepths,soilSource} from '../../../shared/geo.js';
import {GeoService} from './geo.service.js';
@Controller('api/geo')
export class GeoController {
 constructor(private readonly geo:GeoService){}
 @Get('config') config(){return {depths:soilDepths,classes:soilClasses,source:soilSource,geocoder:'Photon / OpenStreetMap',basemap:{url:'https://tile.openstreetmap.org/{z}/{x}/{y}.png',attribution:'© OpenStreetMap contributors'},scope:'Perú',persistence:'browser-per-account'};}
 @Get('places') places(@Query('q') q:unknown){return this.geo.places(q);}
 @Get('soil-context') soil(@Query('lat') lat:unknown,@Query('lon') lon:unknown,@Query('depth') depth:unknown){return this.geo.soil(lat,lon,depth);}
 @Get('soil-overlay') async overlay(@Query() query:Record<string,unknown>,@Res() response:Response){const result=await this.geo.overlay(query);response.setHeader('X-Raster-Bounds',result.bounds.join(','));response.type('png').send(result.png);}
}
