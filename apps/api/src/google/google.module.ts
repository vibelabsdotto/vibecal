import { Logger, Module } from '@nestjs/common';
import { AppConfig } from '../config/app-config';
import { FakeGoogleClient } from './fake-google-client';
import { GoogleClient, HttpGoogleClient } from './google-client';
import { GoogleController } from './google.controller';
import { GoogleService } from './google.service';

@Module({
  controllers: [GoogleController],
  providers: [
    {
      provide: GoogleClient,
      useFactory: (config: AppConfig): GoogleClient => {
        if (config.googleMode === 'fake') {
          if (config.nodeEnv === 'development') {
            new Logger('GoogleModule').warn(
              'GOOGLE_MODE=fake: Google Calendar is simulated in memory',
            );
          }
          return new FakeGoogleClient();
        }
        return new HttpGoogleClient({
          clientId: config.googleClientId,
          clientSecret: config.googleClientSecret,
        });
      },
      inject: [AppConfig],
    },
    GoogleService,
  ],
  exports: [GoogleService, GoogleClient],
})
export class GoogleModule {}
