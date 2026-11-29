import { Module } from '@nestjs/common';
import { AvailabilityModule } from '../availability/availability.module';
import { GoogleModule } from '../google/google.module';
import { BookingsController } from './bookings.controller';
import { BookingsService } from './bookings.service';

@Module({
  imports: [AvailabilityModule, GoogleModule],
  controllers: [BookingsController],
  providers: [BookingsService],
  exports: [BookingsService],
})
export class BookingsModule {}
