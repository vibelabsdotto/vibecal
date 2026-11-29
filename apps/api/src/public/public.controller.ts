import { Controller } from '@nestjs/common';
import { Public } from '../auth/auth.decorators';
import { PublicRateLimit } from '../common/throttle';
import { PublicService } from './public.service';

/** Unauthenticated booking-page API. Booking writes add `@BookingRateLimit()`. */
@Public()
@PublicRateLimit()
@Controller('v1/public')
export class PublicController {
  constructor(private readonly service: PublicService) {}
}
