import { Controller } from '@nestjs/common';
import { EventTypesService } from './event-types.service';

@Controller('v1/event-types')
export class EventTypesController {
  constructor(private readonly service: EventTypesService) {}
}
