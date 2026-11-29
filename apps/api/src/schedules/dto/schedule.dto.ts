import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import {
  END_TIME_OF_DAY_PATTERN,
  IsCalendarDate,
  IsIanaTimeZone,
  TIME_OF_DAY_PATTERN,
  Trim,
} from '../../common/validators';

export const MAX_RULES = 200;
export const MAX_OVERRIDES = 1000;

const START_MESSAGE = '$property must be HH:MM between 00:00 and 23:59';
const END_MESSAGE = '$property must be HH:MM between 00:01 and 24:00';

export class ScheduleRuleDto {
  @IsInt()
  @Min(0)
  @Max(6)
  weekday!: number;

  @IsString()
  @Matches(TIME_OF_DAY_PATTERN, { message: START_MESSAGE })
  start!: string;

  @IsString()
  @Matches(END_TIME_OF_DAY_PATTERN, { message: END_MESSAGE })
  end!: string;
}

/** `start` and `end` both null (or absent) = unavailable all day. */
export class ScheduleOverrideDto {
  @IsCalendarDate()
  date!: string;

  @IsOptional()
  @IsString()
  @Matches(TIME_OF_DAY_PATTERN, { message: START_MESSAGE })
  start?: string | null;

  @IsOptional()
  @IsString()
  @Matches(END_TIME_OF_DAY_PATTERN, { message: END_MESSAGE })
  end?: string | null;
}

/** `POST /schedules`. */
export class CreateScheduleDto {
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name!: string;

  @IsIanaTimeZone()
  timeZone!: string;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_RULES)
  @ValidateNested({ each: true })
  @Type(() => ScheduleRuleDto)
  rules?: ScheduleRuleDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_OVERRIDES)
  @ValidateNested({ each: true })
  @Type(() => ScheduleOverrideDto)
  overrides?: ScheduleOverrideDto[];
}

/** `PUT /schedules/:id`: full replace, every field required. */
export class ReplaceScheduleDto {
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name!: string;

  @IsIanaTimeZone()
  timeZone!: string;

  @IsBoolean()
  isDefault!: boolean;

  @IsArray()
  @ArrayMaxSize(MAX_RULES)
  @ValidateNested({ each: true })
  @Type(() => ScheduleRuleDto)
  rules!: ScheduleRuleDto[];

  @IsArray()
  @ArrayMaxSize(MAX_OVERRIDES)
  @ValidateNested({ each: true })
  @Type(() => ScheduleOverrideDto)
  overrides!: ScheduleOverrideDto[];
}
