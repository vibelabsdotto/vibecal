import { ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { toNodeHandler } from 'better-auth/node';
import helmet from 'helmet';
import { BETTER_AUTH } from './auth/auth.constants';
import type { Auth } from './auth/auth';
import { AppConfig } from './config/app-config';
import { clientIpMiddleware } from './http/client-ip';
import {
  JsonExceptionFilter,
  validationException,
} from './http/json-exception.filter';

/**
 * Shared HTTP setup for main.ts and e2e tests. The app must be created with
 * `{ bodyParser: false }`: Better Auth reads the raw body, so it is mounted
 * before the JSON parser.
 */
export function configureApp(app: NestExpressApplication): void {
  const config = app.get(AppConfig);

  // Requests arrive through the Next.js rewrite (loopback or a private
  // network). Without CLIENT_IP_HEADER the client IP is the rightmost
  // untrusted X-Forwarded-For hop; with it, that header (contract §10).
  app.set('trust proxy', 'loopback, linklocal, uniquelocal');
  app.use(clientIpMiddleware(config.clientIpHeader));
  app.set('x-powered-by', false);
  app.enableCors({
    origin: [config.webUrl],
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type'],
  });
  app.use(helmet({ contentSecurityPolicy: false }));

  const auth = app.get<Auth>(BETTER_AUTH);
  app.use('/api/auth', toNodeHandler(auth));

  app.useBodyParser('json', { limit: '1mb' });
  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
      exceptionFactory: validationException,
    }),
  );
  app.useGlobalFilters(new JsonExceptionFilter());
  app.enableShutdownHooks();
}
