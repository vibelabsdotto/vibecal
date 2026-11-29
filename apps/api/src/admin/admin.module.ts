import { Module } from '@nestjs/common';
import { GoogleModule } from '../google/google.module';
import { InstanceModule } from '../instance/instance.module';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';

@Module({
  imports: [GoogleModule, InstanceModule],
  controllers: [AdminController],
  providers: [AdminService],
})
export class AdminModule {}
