import { Controller, Get, HttpStatus } from '@nestjs/common';
import { Public } from './auth/auth.decorators';
import { ApiError } from './common/api-error';
import { NoRateLimit } from './common/throttle';
import { DatabaseService } from './database/database.service';

@Public()
@NoRateLimit()
@Controller()
export class HealthController {
  constructor(private readonly database: DatabaseService) {}

  /** `GET /api/health` → `{ ok: true, db: true }` (contract §2). */
  @Get('health')
  health(): { ok: true; db: true } {
    if (!this.database.ping()) {
      throw new ApiError(
        HttpStatus.SERVICE_UNAVAILABLE,
        'internal_error',
        'Database unavailable',
      );
    }
    return { ok: true, db: true };
  }
}
