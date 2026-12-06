import {Controller,Get,Res} from '@nestjs/common';
import type {Response} from 'express';
import {SupabaseService} from './supabase/supabase.service.js';
import {AuthService} from './auth/auth.service.js';
@Controller('api/health')
export class HealthController {
 constructor(private readonly supabase:SupabaseService,private readonly auth:AuthService){}
 @Get() health(){return {status:'ok',service:'allpatech-api',stage:3,storage:this.auth.enabled()?'supabase':'local-file',authentication:this.auth.enabled()?'per-device-token':'device-token-optional',telemetryEndpoint:'/api/device/telemetry',legacyReadingsStorage:'local-file',userAccounts:this.auth.enabled()?'email-password-approval':'not-configured'};}
 @Get('supabase') async connection(@Res({passthrough:true}) response:Response){const result=await this.supabase.check();response.status(result.status==='connected'?200:503);return result;}
}
