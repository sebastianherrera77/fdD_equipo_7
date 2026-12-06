import {Body,Controller,Get,Post,Req,Res} from '@nestjs/common';
import type {Request,Response} from 'express';
import {AuthService} from './auth.service.js';
@Controller('api/auth')
export class AuthController {
 constructor(private readonly auth:AuthService){}
 @Get('config') config(){return {enabled:this.auth.enabled(),method:'email-password',session:'http-only-cookie',googleEnabled:false};}
 @Get('me') me(@Req() request:Request){return this.auth.account(request);}
 @Post('signup') signup(@Req() request:Request,@Body() input:unknown){this.auth.assertOrigin(request);return this.auth.signup(input);}
 @Post('login') login(@Req() request:Request,@Res({passthrough:true}) response:Response,@Body() input:unknown){this.auth.assertOrigin(request);return this.auth.login(input,response);}
 @Post('confirm') confirm(@Req() request:Request,@Res({passthrough:true}) response:Response,@Body() input:unknown){this.auth.assertOrigin(request);return this.auth.confirm(input,response);}
 @Post('logout') logout(@Req() request:Request,@Res({passthrough:true}) response:Response){this.auth.assertOrigin(request);return this.auth.logout(request,response);}
}
