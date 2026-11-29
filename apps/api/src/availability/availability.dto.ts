import {
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class SlotsRangeQuery {
  @Matches(DATE, { message: 'from must be YYYY-MM-DD' })
  from!: string;

  @Matches(DATE, { message: 'to must be YYYY-MM-DD' })
  to!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  timeZone?: string;
}

export class SlotsQuery extends SlotsRangeQuery {
  @IsUUID()
  eventTypeId!: string;
}

export class PublicSlotsQuery extends SlotsRangeQuery {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  rescheduleUid?: string;
}
