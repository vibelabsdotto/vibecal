import { Controller } from '@nestjs/common';
import { AvailabilityService } from './availability.service';

@Controller('v1/slots')
export class AvailabilityController {
  constructor(private readonly service: AvailabilityService) {}
}
