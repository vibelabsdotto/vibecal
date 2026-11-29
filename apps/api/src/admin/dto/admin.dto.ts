import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { OptionalNotNull, Trim } from '../../common/validators';
import type { UserRole } from '../../database/schema';

const ROLES: UserRole[] = ['admin', 'user'];

/** `POST /api/v1/admin/users` body (contract §7). */
export class CreateAdminUserDto {
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name!: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsOptional()
  @IsIn(ROLES)
  role?: UserRole;

  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password?: string;
}

/** `PATCH /api/v1/admin/users/:id` body. */
export class UpdateAdminUserDto {
  @OptionalNotNull()
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name?: string;

  @OptionalNotNull()
  @IsIn(ROLES)
  role?: UserRole;
}

/** `PATCH /api/v1/admin/settings` body. */
export class UpdateInstanceSettingsDto {
  @IsBoolean()
  signupOpen!: boolean;
}
