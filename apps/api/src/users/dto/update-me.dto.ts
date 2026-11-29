import { Transform } from 'class-transformer';
import { IsIn, IsString, MaxLength, MinLength } from 'class-validator';
import { IsIanaTimeZone, OptionalNotNull, Trim } from '../../common/validators';

/** `PATCH /api/v1/me` body (contract §7). Username rules are checked in the service. */
export class UpdateMeDto {
  @OptionalNotNull()
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name?: string;

  @OptionalNotNull()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsString()
  username?: string;

  @OptionalNotNull()
  @IsIanaTimeZone()
  timeZone?: string;

  @OptionalNotNull()
  @IsIn(['de', 'en'])
  locale?: 'de' | 'en';

  @OptionalNotNull()
  @IsIn([12, 24])
  timeFormat?: 12 | 24;

  @OptionalNotNull()
  @IsIn([0, 1])
  weekStart?: 0 | 1;
}
