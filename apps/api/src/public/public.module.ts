import { Module } from '@nestjs/common';
import { AvailabilityModule } from '../availability/availability.module';
import { BookingsModule } from '../bookings/bookings.module';
import { GoogleModule } from '../google/google.module';
import { InstanceModule } from '../instance/instance.module';
import { PublicController } from './public.controller';
import { PublicService } from './public.service';
import { TurnstileClient } from './turnstile';

@Module({
  imports: [AvailabilityModule, BookingsModule, GoogleModule, InstanceModule],
  controllers: [PublicController],
  providers: [
    PublicService,
    { provide: TurnstileClient, useFactory: () => new TurnstileClient() },
  ],
  exports: [PublicService],
})
export class PublicModule {}
