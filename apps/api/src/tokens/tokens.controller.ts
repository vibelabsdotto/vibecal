import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { CreateTokenDto } from './dto/create-token.dto';
import { TokensService } from './tokens.service';
import type { ApiTokenDto, CreatedApiTokenDto } from './tokens.types';

@Controller('v1/tokens')
export class TokensController {
  constructor(private readonly service: TokensService) {}

  @Get()
  list(@CurrentUser() user: AuthUser): { items: ApiTokenDto[] } {
    return { items: this.service.list(user.id) };
  }

  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body() body: CreateTokenDto,
  ): CreatedApiTokenDto {
    return this.service.create(user.id, body.name);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string): void {
    this.service.remove(user.id, id);
  }
}
