import { Controller } from '@nestjs/common';
import { BookingsService } from './bookings.service';

@Controller('v1/bookings')
export class BookingsController {
  constructor(private readonly service: BookingsService) {}
}
