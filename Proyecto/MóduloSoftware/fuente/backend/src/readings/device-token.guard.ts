import {CanActivate,ExecutionContext,Inject,Injectable,UnauthorizedException} from '@nestjs/common';
import {timingSafeEqual} from 'node:crypto';
import type {Request} from 'express';
import {APP_CONFIG,type AppConfiguration} from '../config/configuration.js';
@Injectable()
export class DeviceTokenGuard implements CanActivate {
 constructor(@Inject(APP_CONFIG) private readonly config:AppConfiguration){}
 canActivate(context:ExecutionContext):boolean{
  if(!this.config.deviceToken)return true;
  const request=context.switchToHttp().getRequest<Request>();
  const expected=Buffer.from(`Bearer ${this.config.deviceToken}`),actual=Buffer.from(request.headers.authorization??'');
  if(actual.length!==expected.length||!timingSafeEqual(actual,expected))throw new UnauthorizedException('Token inválido');
  return true;
 }
}
