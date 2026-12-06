import {ArgumentsHost,Catch,ExceptionFilter,HttpException,Logger} from '@nestjs/common';
import type {Response} from 'express';
@Catch()
export class HttpErrorFilter implements ExceptionFilter {
 private readonly logger=new Logger('HttpError');
 catch(exception:unknown,host:ArgumentsHost){
  const response=host.switchToHttp().getResponse<Response>();
  const status=exception instanceof HttpException?exception.getStatus():500;
  const error=exception instanceof HttpException?exception.message:'Error interno del servidor';
  if(status>=500)this.logger.error('Fallo del servidor. No se incluye el cuerpo de la solicitud ni credenciales.');
  response.status(status).json({error});
 }
}
