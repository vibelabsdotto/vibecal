import { Controller } from '@nestjs/common';
import { SchedulesService } from './schedules.service';

@Controller('v1/schedules')
export class SchedulesController {
  constructor(private readonly service: SchedulesService) {}
}
