import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../app.module';
import { configureApp } from '../app.setup';
import { generateApiToken } from '../auth/api-token';
import { newId, nowIso } from '../common/ids';
import { AppConfig, loadConfig } from '../config/app-config';
import { DatabaseService } from '../database/database.service';
import { apiTokens } from '../database/schema';

export const TEST_WEB_URL = 'http://localhost:3040';

export interface TestApp {
  app: NestExpressApplication;
  server: Parameters<typeof request>[0];
  config: AppConfig;
  database: DatabaseService;
  close: () => Promise<void>;
}

/**
 * Boots the full AppModule against an in-memory SQLite database with the
 * same HTTP setup as main.ts. `customize` can override providers, e.g.
 * `(b) => b.overrideProvider(GoogleClient).useValue(fakeGoogle)`.
 */
export async function createTestApp(
  options: {
    env?: Record<string, string>;
    customize?: (builder: TestingModuleBuilder) => TestingModuleBuilder;
  } = {},
): Promise<TestApp> {
  const config = loadConfig({
    NODE_ENV: 'test',
    DATABASE_PATH: ':memory:',
    WEB_URL: TEST_WEB_URL,
    BETTER_AUTH_URL: TEST_WEB_URL,
    ...options.env,
  });
  let builder = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(AppConfig)
    .useValue(config);
  if (options.customize) builder = options.customize(builder);
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({
    bodyParser: false,
    logger: false,
  });
  configureApp(app);
  await app.init();
  return {
    app,
    server: app.getHttpServer() as Parameters<typeof request>[0],
    config,
    database: app.get(DatabaseService),
    close: () => app.close(),
  };
}

export interface TestUser {
  id: string;
  email: string;
  username: string;
  /** `Cookie` header value carrying the Better Auth session. */
  cookie: string;
}

/** Signs up through Better Auth (same request the web sends) and returns the session cookie. */
export async function signUpUser(
  testApp: TestApp,
  input: {
    email?: string;
    name?: string;
    password?: string;
    timeZone?: string;
  } = {},
): Promise<TestUser> {
  const email = input.email ?? `host-${newId().slice(0, 8)}@example.com`;
  const res = await request(testApp.server)
    .post('/api/auth/sign-up/email')
    .set('Origin', testApp.config.webUrl)
    .send({
      name: input.name ?? 'Test Host',
      email,
      password: input.password ?? 'correct-horse-battery',
      ...(input.timeZone ? { timeZone: input.timeZone } : {}),
    });
  if (res.status !== 200) {
    throw new Error(
      `sign-up failed: ${res.status} ${JSON.stringify(res.body)}`,
    );
  }
  const setCookie = res.headers['set-cookie'] as unknown as
    string[] | undefined;
  const cookie = (setCookie ?? []).map((c) => c.split(';')[0]).join('; ');
  const body = res.body as { user: { id: string; username: string } };
  return { id: body.user.id, email, username: body.user.username, cookie };
}

/** Inserts an API token for `userId` and returns the plaintext `vcal_…` value. */
export function createTestToken(
  testApp: TestApp,
  userId: string,
  name = 'test',
): string {
  const { token, hash, prefix } = generateApiToken();
  testApp.database.db
    .insert(apiTokens)
    .values({
      id: newId(),
      userId,
      name,
      tokenHash: hash,
      prefix,
      createdAt: nowIso(),
    })
    .run();
  return token;
}
