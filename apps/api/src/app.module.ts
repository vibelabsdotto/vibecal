import { Module } from '@nestjs/common';
import { AdminModule } from './admin/admin.module';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuthGuard } from './auth/auth.guard';
import { AuthModule } from './auth/auth.module';
import { AvailabilityModule } from './availability/availability.module';
import { BookingsModule } from './bookings/bookings.module';
import { CommonModule } from './common/common.module';
import { RATE_LIMITS } from './common/throttle';
import { AppConfigModule } from './config/app-config.module';
import { DatabaseModule } from './database/database.module';
import { EventTypesModule } from './event-types/event-types.module';
import { GoogleModule } from './google/google.module';
import { throttlerTracker } from './http/client-ip';
import { HealthController } from './health.controller';
import { PublicModule } from './public/public.module';
import { SchedulesModule } from './schedules/schedules.module';
import { TokensModule } from './tokens/tokens.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    AppConfigModule,
    DatabaseModule,
    CommonModule,
    AuthModule,
    ThrottlerModule.forRoot({
      throttlers: [{ name: 'default', ...RATE_LIMITS.default }],
      getTracker: throttlerTracker,
    }),
    UsersModule,
    EventTypesModule,
    SchedulesModule,
    TokensModule,
    GoogleModule,
    AvailabilityModule,
    BookingsModule,
    PublicModule,
    AdminModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useExisting: AuthGuard },
  ],
})
export class AppModule {}
