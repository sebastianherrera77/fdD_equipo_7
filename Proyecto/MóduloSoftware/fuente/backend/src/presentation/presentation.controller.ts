import {BadRequestException,Body,Controller,Get,Header,Post,Req} from '@nestjs/common';
import type {Request} from 'express';
import {PresentationService} from './presentation.service.js';
import {AuthService} from '../auth/auth.service.js';

@Controller('api/presentation')
export class PresentationController {
 constructor(private readonly presentation:PresentationService,private readonly auth:AuthService){}
 @Get()
 @Header('Cache-Control','no-store')
 get(@Req() request:Request){return this.presentation.read(request.headers['x-presentation-key']);}
 @Get('dashboard')
 @Header('Cache-Control','no-store')
 dashboard(@Req() request:Request){return this.presentation.dashboard(request.headers['x-presentation-key']);}
 @Post('context')
 async context(@Req() request:Request,@Body() body:unknown){
  this.auth.assertOrigin(request);const account=await this.auth.approved(request);
  if(!body||typeof body!=='object'||Array.isArray(body)||!('context' in body))throw new BadRequestException('Contexto compartido requerido.');
  return this.presentation.updateContext(account.user.id,this.auth.token(request),(body as {context:unknown}).context);
 }
}
