import {Controller,Get,Inject,InternalServerErrorException} from '@nestjs/common';
import {readFile} from 'node:fs/promises';
import {validateDatabase} from '../../../shared/domain.js';
import {validateCropCatalog} from '../../../shared/model.js';
import {APP_CONFIG,type AppConfiguration} from '../config/configuration.js';
import {AuthService} from '../auth/auth.service.js';
import type {Request} from 'express';
import {Req} from '@nestjs/common';
@Controller('api/soils')
export class CatalogController {
 constructor(@Inject(APP_CONFIG) private readonly config:AppConfiguration,private readonly auth:AuthService){}
 @Get() async getCatalog(@Req() request:Request){
  if(this.auth.enabled()){
   await this.auth.approved(request);
   return {version:2,crops:[],catalogStatus:'structured-review',message:'El catálogo de Supabase está disponible para consulta en /api/catalog. El análisis automático requiere revisión agronómica e integración del evaluador estructurado.'};
  }
  const data:unknown=JSON.parse(await readFile(this.config.catalogFile,'utf8'));
  if(!validateDatabase(data)&&!validateCropCatalog(data))throw new InternalServerErrorException('Base de suelos inválida');
  return data;
 }
}
