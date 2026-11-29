import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { CurrentUser, Public } from '../auth/auth.decorators';
import { AuthService } from '../auth/auth.service';
import type { AuthUser } from '../auth/auth.types';
import { PublicRateLimit } from '../common/throttle';
import { UpdateGoogleDto } from './google.dto';
import { GoogleService } from './google.service';
import type { GoogleStatus } from './google.types';

@Controller('v1/google')
export class GoogleController {
  constructor(
    private readonly service: GoogleService,
    private readonly auth: AuthService,
  ) {}

  @Get()
  status(@CurrentUser() user: AuthUser): GoogleStatus {
    return this.service.getStatus(user.id);
  }

  @Patch()
  update(
    @CurrentUser() user: AuthUser,
    @Body() body: UpdateGoogleDto,
  ): GoogleStatus {
    return this.service.update(user.id, body);
  }

  @Delete()
  @HttpCode(204)
  async disconnect(@CurrentUser() user: AuthUser): Promise<void> {
    await this.service.disconnect(user.id);
  }

  @Post('connect')
  @HttpCode(200)
  connect(@CurrentUser() user: AuthUser): { url: string } {
    return this.service.createConnectUrl(user.id);
  }

  @Post('sync-calendars')
  @HttpCode(200)
  sync(@CurrentUser() user: AuthUser): Promise<GoogleStatus> {
    return this.service.syncCalendars(user.id);
  }

  /** OAuth redirect URI: always answers 302 to the web settings page. */
  @Public()
  @PublicRateLimit()
  @Get('callback')
  async callback(
    @Req() request: Request,
    @Res() response: Response,
    @Query('code') code?: string,
    @Query('state') state?: string,
    @Query('error') error?: string,
  ): Promise<void> {
    const session = await this.auth.authenticate(request);
    const location = await this.service.handleCallback(
      { code: str(code), state: str(state), error: str(error) },
      session?.id ?? null,
    );
    response.redirect(302, location);
  }
}

function str(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}
