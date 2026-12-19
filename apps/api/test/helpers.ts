import { afterAll, beforeAll, beforeEach } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { ExtractorChain } from '@medscan/ai';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createDb, type Db } from '../src/lib/db.js';

export const TEST_PASSWORD = 'correct horse battery staple';

const baseEnv = {
  ...process.env,
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  DATABASE_URL:
    process.env.DATABASE_URL ?? 'postgresql://medscan:medscan@localhost:5432/medscan_test',
  JWT_SECRET: 'test-secret-that-is-long-enough-for-hs256-signing',
  AI_PROVIDER: 'mock',
};

/** Builds the app against the test database and truncates every table before each test. */
export function useTestApp(
  options: {
    authRateLimitMax?: number;
    env?: Record<string, string>;
    extractor?: ExtractorChain;
  } = {},
) {
  const ctx = {} as { app: FastifyInstance; db: Db };
  const config = loadConfig({ ...baseEnv, ...options.env });

  beforeAll(async () => {
    ctx.db = createDb(config.DATABASE_URL);
    ctx.app = await buildApp({
      config,
      db: ctx.db,
      authRateLimitMax: options.authRateLimitMax ?? 1000,
      extractor: options.extractor,
    });
    await ctx.app.ready();
  });

  beforeEach(async () => {
    await ctx.db.$executeRawUnsafe('TRUNCATE users, identities, sessions, scans CASCADE');
  });

  afterAll(async () => {
    await ctx.app.close();
    await ctx.db.$disconnect();
  });

  return ctx;
}

let counter = 0;
export function uniqueEmail() {
  counter += 1;
  return `user${counter}@example.com`;
}

/** Registers a user and returns the access token. */
export async function registerUser(app: FastifyInstance, locale = 'en') {
  const res = await app.inject({
    method: 'POST',
    url: '/auth/register',
    payload: { email: uniqueEmail(), password: TEST_PASSWORD, locale },
  });
  const body = res.json();
  return { userId: body.user.id as string, token: body.accessToken as string };
}

/** Builds a multipart/form-data body with a single file part. */
export function multipartBody(content: Buffer, field = 'image', filename = 'photo.jpg') {
  const boundary = '----medscan-test-boundary';
  const payload = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${field}"; filename="${filename}"\r\n` +
        'Content-Type: application/octet-stream\r\n\r\n',
    ),
    content,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return { payload, headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

export const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 1)]);
export const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64, 2),
]);
