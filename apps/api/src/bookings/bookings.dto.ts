import { Transform, Type } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CreatePublicBookingDto {
  @IsString()
  @MaxLength(64)
  username!: string;

  @IsString()
  @MaxLength(60)
  slug!: string;

  @IsISO8601({ strict: true })
  start!: string;

  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name!: string;

  @Transform(trim)
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsString()
  @MaxLength(64)
  timeZone!: string;

  @IsOptional()
  @IsIn(['de', 'en'])
  locale?: 'de' | 'en';

  @IsOptional()
  @IsString()
  @MaxLength(64)
  rescheduleUid?: string;

  /** Cloudflare Turnstile response token; required when TURNSTILE_SECRET_KEY is set. */
  @IsOptional()
  @IsString()
  @MaxLength(4096)
  turnstileToken?: string;

  /** Honeypot: humans never see this field, so any value means a bot. */
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  website?: string;
}

export class CancelBookingDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reason?: string;
}

export const BOOKING_LIST_STATUSES = ['upcoming', 'past', 'cancelled'] as const;
export type BookingListStatus = (typeof BOOKING_LIST_STATUSES)[number];

export class ListBookingsQuery {
  @IsOptional()
  @IsIn(BOOKING_LIST_STATUSES)
  status?: BookingListStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  cursor?: string;
}
