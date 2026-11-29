import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

@Injectable()
export class AvailabilityService {
  constructor(private readonly database: DatabaseService) {}
}
