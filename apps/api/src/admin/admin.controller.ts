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
import { AdminOnly, CurrentUser } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import {
  InstanceService,
  type InstanceSettingsDto,
} from '../instance/instance.service';
import { AdminService } from './admin.service';
import type { AdminUserDto } from './admin.types';
import {
  CreateAdminUserDto,
  UpdateAdminUserDto,
  UpdateInstanceSettingsDto,
} from './dto/admin.dto';

/** User management and instance settings (contract §7 "Admin"). */
@AdminOnly()
@Controller('v1/admin')
export class AdminController {
  constructor(
    private readonly admin: AdminService,
    private readonly instance: InstanceService,
  ) {}

  @Get('users')
  list(): { items: AdminUserDto[] } {
    return { items: this.admin.listUsers() };
  }

  @Post('users')
  create(
    @CurrentUser() user: AuthUser,
    @Body() body: CreateAdminUserDto,
  ): Promise<AdminUserDto> {
    return this.admin.createUser(user, body);
  }

  @Patch('users/:id')
  update(
    @Param('id') id: string,
    @Body() body: UpdateAdminUserDto,
  ): AdminUserDto {
    return this.admin.updateUser(id, body);
  }

  @Delete('users/:id')
  @HttpCode(204)
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<void> {
    return this.admin.deleteUser(user, id);
  }

  @Get('settings')
  settings(): InstanceSettingsDto {
    return this.instance.getSettings();
  }

  @Patch('settings')
  updateSettings(@Body() body: UpdateInstanceSettingsDto): InstanceSettingsDto {
    return this.instance.updateSettings(body);
  }
}
