import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import { CurrentUser } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { CreateScheduleDto, ReplaceScheduleDto } from './dto/schedule.dto';
import { SchedulesService } from './schedules.service';
import type { ScheduleDto } from './schedules.types';

@Controller('v1/schedules')
export class SchedulesController {
  constructor(private readonly service: SchedulesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser): { items: ScheduleDto[] } {
    return { items: this.service.list(user.id) };
  }

  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body() body: CreateScheduleDto,
  ): ScheduleDto {
    return this.service.create(user.id, body);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string): ScheduleDto {
    return this.service.get(user.id, id);
  }

  @Put(':id')
  replace(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: ReplaceScheduleDto,
  ): ScheduleDto {
    return this.service.replace(user.id, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string): void {
    this.service.remove(user.id, id);
  }
}
