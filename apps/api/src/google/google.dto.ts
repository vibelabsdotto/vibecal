import {
  ArrayMaxSize,
  IsArray,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class UpdateGoogleDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(512)
  targetCalendarId?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(250)
  @IsString({ each: true })
  @MaxLength(512, { each: true })
  conflictCalendarIds?: string[];
}
