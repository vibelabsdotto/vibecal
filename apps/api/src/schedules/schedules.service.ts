import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

@Injectable()
export class SchedulesService {
  constructor(private readonly database: DatabaseService) {}
}
