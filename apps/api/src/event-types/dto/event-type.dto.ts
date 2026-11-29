import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { OptionalNotNull, Trim } from '../../common/validators';
import { EVENT_TYPE_SLUG_MAX, EVENT_TYPE_SLUG_PATTERN } from '../slug';

const SLUG_MESSAGE =
  'slug must be lowercase letters, digits and single dashes (e.g. intro-call)';

/** Optional fields shared by create and update. */
class EventTypeFieldsDto {
  @OptionalNotNull()
  @Trim()
  @IsString()
  @MaxLength(EVENT_TYPE_SLUG_MAX)
  @Matches(EVENT_TYPE_SLUG_PATTERN, { message: SLUG_MESSAGE })
  slug?: string;

  @OptionalNotNull()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(480)
  slotIntervalMinutes?: number | null;

  @OptionalNotNull()
  @IsInt()
  @Min(0)
  @Max(240)
  bufferBeforeMinutes?: number;

  @OptionalNotNull()
  @IsInt()
  @Min(0)
  @Max(240)
  bufferAfterMinutes?: number;

  @OptionalNotNull()
  @IsInt()
  @Min(0)
  @Max(43200)
  minimumNoticeMinutes?: number;

  @OptionalNotNull()
  @IsInt()
  @Min(1)
  @Max(365)
  bookingWindowDays?: number;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  scheduleId?: string | null;

  @OptionalNotNull()
  @IsBoolean()
  hidden?: boolean;

  @OptionalNotNull()
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  position?: number;
}

/** `PATCH /event-types/:id`: every field optional. */
export class UpdateEventTypeDto extends EventTypeFieldsDto {
  @OptionalNotNull()
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  title?: string;

  @OptionalNotNull()
  @IsInt()
  @Min(5)
  @Max(480)
  durationMinutes?: number;
}

/** `POST /event-types`: `title` and `durationMinutes` are required, `slug` defaults from the title. */
export class CreateEventTypeDto extends EventTypeFieldsDto {
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  title!: string;

  @IsInt()
  @Min(5)
  @Max(480)
  durationMinutes!: number;
}
