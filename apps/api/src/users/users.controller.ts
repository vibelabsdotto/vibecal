import { Body, Controller, Delete, Get, Patch } from '@nestjs/common';
import { CurrentUser } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { UpdateMeDto } from './dto/update-me.dto';
import { UsersService } from './users.service';
import type { SignInMethodsDto, UserDto } from './users.types';

@Controller('v1/me')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  me(@CurrentUser() user: AuthUser): UserDto {
    return this.users.getMe(user.id);
  }

  @Patch()
  update(@CurrentUser() user: AuthUser, @Body() body: UpdateMeDto): UserDto {
    return this.users.updateMe(user.id, body);
  }

  @Get('sign-in-methods')
  signInMethods(@CurrentUser() user: AuthUser): SignInMethodsDto {
    return this.users.getSignInMethods(user.id);
  }

  @Delete('sign-in-methods/google')
  unlinkGoogle(@CurrentUser() user: AuthUser): SignInMethodsDto {
    return this.users.unlinkGoogle(user.id);
  }
}
