import { Injectable } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { AvailabilityService } from '../availability/availability.service';
import type { PublicSlotsQuery } from '../availability/availability.dto';
import type { SlotsResult } from '../availability/slots';
import { badRequest, captchaFailed, notFound } from '../common/api-error';
import { AppConfig } from '../config/app-config';
import { DatabaseService } from '../database/database.service';
import {
  eventTypes,
  user,
  type EventTypeRow,
  type UserRow,
} from '../database/schema';
import type { CreatePublicBookingDto } from '../bookings/bookings.dto';
import { BookingsService } from '../bookings/bookings.service';
import type { PublicBooking } from '../bookings/bookings.types';
import { GoogleService } from '../google/google.service';
import { TurnstileClient } from './turnstile';
import type {
  PublicEventTypePage,
  PublicHost,
  PublicProfile,
} from './public.types';

/** Booking-page reads and writes. Never exposes host email or Google data. */
@Injectable()
export class PublicService {
  constructor(
    private readonly database: DatabaseService,
    private readonly google: GoogleService,
    private readonly availability: AvailabilityService,
    private readonly bookings: BookingsService,
    private readonly config: AppConfig,
    private readonly turnstile: TurnstileClient,
  ) {}

  getProfile(username: string): PublicProfile {
    const host = this.findHost(username);
    const types = this.database.db
      .select()
      .from(eventTypes)
      .where(and(eq(eventTypes.userId, host.id), eq(eventTypes.hidden, false)))
      .orderBy(asc(eventTypes.position), asc(eventTypes.createdAt))
      .all();
    return {
      user: this.toHost(host),
      eventTypes: types.map((type) => ({
        slug: type.slug,
        title: type.title,
        description: type.description,
        durationMinutes: type.durationMinutes,
      })),
    };
  }

  getEventType(username: string, slug: string): PublicEventTypePage {
    const host = this.findHost(username);
    const type = this.findEventType(host, slug);
    return {
      user: this.toHost(host),
      eventType: {
        slug: type.slug,
        title: type.title,
        description: type.description,
        durationMinutes: type.durationMinutes,
        bookingWindowDays: type.bookingWindowDays,
      },
    };
  }

  /** `timeZone` defaults to the host's. */
  getSlots(
    username: string,
    slug: string,
    query: PublicSlotsQuery,
  ): Promise<SlotsResult> {
    const host = this.findHost(username);
    const type = this.findEventType(host, slug);
    return this.availability.getSlots({
      userId: host.id,
      eventType: type,
      from: query.from,
      to: query.to,
      timeZone: query.timeZone ?? host.timeZone,
      excludeBookingUid: query.rescheduleUid,
    });
  }

  /**
   * Create or reschedule. With `TURNSTILE_SECRET_KEY` set, `turnstileToken`
   * must pass Cloudflare's check first (`400 captcha_failed`).
   */
  async book(
    input: CreatePublicBookingDto,
    clientIp?: string,
  ): Promise<PublicBooking> {
    if (input.website !== undefined && input.website.trim() !== '') {
      throw badRequest('Invalid request');
    }
    const host = this.findHost(input.username);
    const type = this.findEventType(host, input.slug);
    const secret = this.config.turnstileSecretKey;
    if (secret) {
      const token = input.turnstileToken?.trim();
      if (!token || !(await this.turnstile.verify(secret, token, clientIp))) {
        throw captchaFailed();
      }
    }
    return this.bookings.book(host, type, input);
  }

  private findHost(username: string): UserRow {
    const host = this.database.db
      .select()
      .from(user)
      .where(eq(user.username, username.toLowerCase()))
      .get();
    if (!host) throw notFound('User not found');
    return host;
  }

  private findEventType(host: UserRow, slug: string): EventTypeRow {
    const type = this.database.db
      .select()
      .from(eventTypes)
      .where(
        and(
          eq(eventTypes.userId, host.id),
          eq(eventTypes.slug, slug.toLowerCase()),
        ),
      )
      .get();
    if (!type) throw notFound('Event type not found');
    return type;
  }

  private toHost(host: UserRow): PublicHost {
    return {
      name: host.name,
      username: host.username,
      timeZone: host.timeZone,
      locale: host.locale,
      available: this.google.isAvailable(host.id),
    };
  }
}
