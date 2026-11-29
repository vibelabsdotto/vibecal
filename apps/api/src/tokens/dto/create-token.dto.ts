import { IsString, MaxLength, MinLength } from 'class-validator';
import { Trim } from '../../common/validators';

export class CreateTokenDto {
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name!: string;
}
