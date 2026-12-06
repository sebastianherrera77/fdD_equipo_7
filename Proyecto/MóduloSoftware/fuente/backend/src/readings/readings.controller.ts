import {Body,Controller,Get,Post,Query,Req,UseGuards} from '@nestjs/common';
import type {Request} from 'express';
import {AuthService} from '../auth/auth.service.js';
import {ReadingsService} from './readings.service.js';
import {DeviceTokenGuard} from './device-token.guard.js';
@Controller('api/readings')
export class ReadingsController {
 constructor(private readonly readings:ReadingsService,private readonly auth:AuthService){}
 @Post() @UseGuards(DeviceTokenGuard)
 ingest(@Body() body:unknown){return this.readings.ingest(body);}
 @Get('latest') latest(@Req() request:Request){return this.auth.enabled()?this.auth.latest(request):this.readings.latest();}
 @Get('history') async history(@Query('limit') raw:unknown,@Req() request:Request){const limit=this.readings.historyLimit(raw);if(!this.auth.enabled())return this.readings.history(raw);const readings=await this.auth.readings(request,limit+1);return {readings:readings.slice(0,limit).reverse(),limit,truncated:readings.length>limit};}
}
