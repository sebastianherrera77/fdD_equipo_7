import type {Reading,StoredReading} from '../../../shared/domain.js';
export const READINGS_REPOSITORY=Symbol('READINGS_REPOSITORY');
export interface ReadingHistory {readings:StoredReading[];limit:number;truncated:boolean;}
export interface ReadingsRepository {
 append(reading:Reading):Promise<StoredReading>;
 latest():StoredReading|null;
 history(limit:number):Promise<ReadingHistory>;
}
