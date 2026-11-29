import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { Public } from '../auth/auth.decorators';
import { PublicSlotsQuery } from '../availability/availability.dto';
import type { SlotsResult } from '../availability/slots';
import {
  CancelBookingDto,
  CreatePublicBookingDto,
} from '../bookings/bookings.dto';
import { BookingsService } from '../bookings/bookings.service';
import type { PublicBooking } from '../bookings/bookings.types';
import { BookingRateLimit, PublicRateLimit } from '../common/throttle';
import { ClientIp } from '../http/client-ip';
import {
  InstanceService,
  type PublicInstanceDto,
} from '../instance/instance.service';
import { PublicService } from './public.service';
import type { PublicEventTypePage, PublicProfile } from './public.types';

/** Unauthenticated booking-page API (contract §7 "Public"). */
@Public()
@PublicRateLimit()
@Controller('v1/public')
export class PublicController {
  constructor(
    private readonly service: PublicService,
    private readonly bookings: BookingsService,
    private readonly instance: InstanceService,
  ) {}

  @Get('instance')
  instanceInfo(): PublicInstanceDto {
    return this.instance.getPublicInfo();
  }

  @Get('users/:username')
  profile(@Param('username') username: string): PublicProfile {
    return this.service.getProfile(username);
  }

  @Get('users/:username/event-types/:slug')
  eventType(
    @Param('username') username: string,
    @Param('slug') slug: string,
  ): PublicEventTypePage {
    return this.service.getEventType(username, slug);
  }

  @Get('users/:username/event-types/:slug/slots')
  slots(
    @Param('username') username: string,
    @Param('slug') slug: string,
    @Query() query: PublicSlotsQuery,
  ): Promise<SlotsResult> {
    return this.service.getSlots(username, slug, query);
  }

  @BookingRateLimit()
  @Post('bookings')
  book(
    @Body() body: CreatePublicBookingDto,
    @ClientIp() clientIp: string | undefined,
  ): Promise<PublicBooking> {
    return this.service.book(body, clientIp);
  }

  @Get('bookings/:uid')
  booking(@Param('uid') uid: string): PublicBooking {
    return this.bookings.getPublic(uid);
  }

  @BookingRateLimit()
  @Post('bookings/:uid/cancel')
  @HttpCode(200)
  cancel(
    @Param('uid') uid: string,
    @Body() body: CancelBookingDto,
  ): Promise<PublicBooking> {
    return this.bookings.cancelPublic(uid, body.reason);
  }
}
