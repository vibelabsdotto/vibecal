import { Controller, Get, Query } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { CurrentUser } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { notFound } from '../common/api-error';
import { DatabaseService } from '../database/database.service';
import { eventTypes } from '../database/schema';
import { SlotsQuery } from './availability.dto';
import { AvailabilityService } from './availability.service';
import type { SlotsResult } from './slots';

@Controller('v1/slots')
export class AvailabilityController {
  constructor(
    private readonly service: AvailabilityService,
    private readonly database: DatabaseService,
  ) {}

  /** Slots of one of the caller's event types; `timeZone` defaults to the user's. */
  @Get()
  slots(
    @CurrentUser() user: AuthUser,
    @Query() query: SlotsQuery,
  ): Promise<SlotsResult> {
    const eventType = this.database.db
      .select()
      .from(eventTypes)
      .where(
        and(
          eq(eventTypes.id, query.eventTypeId),
          eq(eventTypes.userId, user.id),
        ),
      )
      .get();
    if (!eventType) throw notFound('Event type not found');
    return this.service.getSlots({
      userId: user.id,
      eventType,
      from: query.from,
      to: query.to,
      timeZone: query.timeZone ?? user.timeZone,
    });
  }
}
