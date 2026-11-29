import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { CancelBookingDto, ListBookingsQuery } from './bookings.dto';
import { BookingsService } from './bookings.service';
import type { Booking, BookingPage } from './bookings.types';

/** Host bookings. `:id` accepts the booking id or its public uid. */
@Controller('v1/bookings')
export class BookingsController {
  constructor(private readonly service: BookingsService) {}

  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListBookingsQuery,
  ): BookingPage {
    return this.service.list(user.id, query);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string): Booking {
    return this.service.get(user.id, id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: CancelBookingDto,
  ): Promise<Booking> {
    return this.service.cancelByHost(user.id, id, body.reason);
  }
}
