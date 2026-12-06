import {Controller,Get,Query,Req} from '@nestjs/common';
import type {Request} from 'express';
import {CatalogService} from './catalog.service.js';
@Controller('api/catalog')
export class StructuredCatalogController {
 constructor(private readonly catalog:CatalogService){}
 @Get() list(@Req() request:Request,@Query('limit') limit:unknown,@Query('offset') offset:unknown){return this.catalog.list(request,limit,offset);}
}
