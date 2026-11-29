import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { CreateEventTypeDto, UpdateEventTypeDto } from './dto/event-type.dto';
import { EventTypesService } from './event-types.service';
import type { EventTypeDto } from './event-types.types';

@Controller('v1/event-types')
export class EventTypesController {
  constructor(private readonly service: EventTypesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser): { items: EventTypeDto[] } {
    return { items: this.service.list(user) };
  }

  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body() body: CreateEventTypeDto,
  ): EventTypeDto {
    return this.service.create(user, body);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string): EventTypeDto {
    return this.service.get(user, id);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: UpdateEventTypeDto,
  ): EventTypeDto {
    return this.service.update(user, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string): void {
    this.service.remove(user.id, id);
  }
}
