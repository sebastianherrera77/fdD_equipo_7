import {DynamicModule,Module} from '@nestjs/common';
import {ConfigModule,ConfigService} from '@nestjs/config';
import path from 'node:path';
import {APP_CONFIG,PROJECT_ROOT,resolveConfiguration,validateEnvironment,type AppOverrides} from './config/configuration.js';
import {ReadingsController} from './readings/readings.controller.js';
import {ReadingsService} from './readings/readings.service.js';
import {TelemetryController} from './readings/telemetry.controller.js';
import {SamplingController} from './sampling/sampling.controller.js';
import {FileReadingsRepository} from './readings/file-readings.repository.js';
import {READINGS_REPOSITORY} from './readings/readings.repository.js';
import {DeviceTokenGuard} from './readings/device-token.guard.js';
import {CatalogController} from './catalog/catalog.controller.js';
import {CatalogService} from './catalog/catalog.service.js';
import {StructuredCatalogController} from './catalog/structured-catalog.controller.js';
import {HealthController} from './health.controller.js';
import {SupabaseService,SUPABASE_HTTP} from './supabase/supabase.service.js';
import {AuthService} from './auth/auth.service.js';
import {AuthController} from './auth/auth.controller.js';
import {GeoController} from './geo/geo.controller.js';
import {GeoService,OpenLandMapRaster,SOIL_RASTER,type RasterReader} from './geo/geo.service.js';
import {PresentationService} from './presentation/presentation.service.js';
import {PresentationController} from './presentation/presentation.controller.js';
@Module({})
export class AppModule {
 static register(overrides:AppOverrides={},http:typeof fetch=globalThis.fetch,raster:RasterReader=new OpenLandMapRaster()):DynamicModule{
  return {module:AppModule,imports:[ConfigModule.forRoot({isGlobal:true,envFilePath:path.join(PROJECT_ROOT,'.env'),validate:validateEnvironment})],controllers:[PresentationController,SamplingController,TelemetryController,GeoController,AuthController,ReadingsController,CatalogController,StructuredCatalogController,HealthController],providers:[
   {provide:APP_CONFIG,inject:[ConfigService],useFactory:(config:ConfigService)=>resolveConfiguration(Object.fromEntries(['HOST','PORT','APP_URL','APP_ALLOWED_ORIGINS','PRESENTATION_KEY','PRESENTATION_OWNER_ID','PRESENTATION_DEVICE_ID','PRESENTATION_EXPIRES_AT','NODE_ENV','DEVICE_TOKEN','RUNTIME_DIRECTORY','CATALOG_FILE','FRONTEND_DIRECTORY','SUPABASE_URL','SUPABASE_PUBLISHABLE_KEY'].map(k=>[k,config.get(k)])),overrides)},
   CatalogService,GeoService,{provide:SOIL_RASTER,useValue:raster},AuthService,SupabaseService,{provide:SUPABASE_HTTP,useValue:http},ReadingsService,DeviceTokenGuard,PresentationService,{provide:READINGS_REPOSITORY,useClass:FileReadingsRepository}
  ]};
 }
}
