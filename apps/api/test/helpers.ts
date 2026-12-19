import { afterAll, beforeAll, beforeEach } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createDb, type Db } from '../src/lib/db.js';

export const TEST_PASSWORD = 'correct horse battery staple';

const config = loadConfig({
  ...process.env,
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  DATABASE_URL:
    process.env.DATABASE_URL ?? 'postgresql://medscan:medscan@localhost:5432/medscan_test',
  JWT_SECRET: 'test-secret-that-is-long-enough-for-hs256-signing',
});

/** Builds the app against the test database and truncates every table before each test. */
export function useTestApp(options: { authRateLimitMax?: number } = {}) {
  const ctx = {} as { app: FastifyInstance; db: Db };

  beforeAll(async () => {
    ctx.db = createDb(config.DATABASE_URL);
    ctx.app = await buildApp({
      config,
      db: ctx.db,
      authRateLimitMax: options.authRateLimitMax ?? 1000,
    });
    await ctx.app.ready();
  });

  beforeEach(async () => {
    await ctx.db.$executeRawUnsafe('TRUNCATE users, identities, sessions CASCADE');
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
