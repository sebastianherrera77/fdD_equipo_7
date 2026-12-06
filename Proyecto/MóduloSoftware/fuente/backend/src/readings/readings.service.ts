import {BadRequestException,Inject,Injectable,NotFoundException} from '@nestjs/common';
import {validateReading} from '../../../shared/domain.js';
import {READINGS_REPOSITORY,type ReadingsRepository} from './readings.repository.js';
@Injectable()
export class ReadingsService {
 constructor(@Inject(READINGS_REPOSITORY) private readonly repository:ReadingsRepository){}
 async ingest(input:unknown){
  if(!validateReading(input))throw new BadRequestException('Se requieren números: ph 0–14, moisture 0–100 %, temperature −40–125 °C, ec 0–100 mS/cm.');
  const reading=await this.repository.append(input);return {ok:true,timestamp:reading.timestamp};
 }
 latest(){const reading=this.repository.latest();if(!reading)throw new NotFoundException('Sin lecturas en esta ejecución');return reading;}
 historyLimit(raw:unknown){const limit=raw===undefined?100:Number(raw);if(!Number.isInteger(limit)||limit<1||limit>500)throw new BadRequestException('limit debe ser un entero entre 1 y 500');return limit;}
 history(raw:unknown){return this.repository.history(this.historyLimit(raw));}
}
