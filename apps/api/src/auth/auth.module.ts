import { Global, Module } from '@nestjs/common';
import { AppConfig } from '../config/app-config';
import { DatabaseService } from '../database/database.service';
import { BETTER_AUTH } from './auth.constants';
import { createAuth } from './auth';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';

@Global()
@Module({
  providers: [
    {
      provide: BETTER_AUTH,
      useFactory: (database: DatabaseService, config: AppConfig) =>
        createAuth(database.db, config),
      inject: [DatabaseService, AppConfig],
    },
    AuthService,
    AuthGuard,
  ],
  exports: [BETTER_AUTH, AuthService, AuthGuard],
})
export class AuthModule {}
