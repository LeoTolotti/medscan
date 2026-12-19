import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';

describe('loadConfig', () => {
  it('applies defaults', () => {
    const config = loadConfig({
      DATABASE_URL: 'postgresql://x',
      JWT_SECRET: 'a'.repeat(32),
    });
    expect(config).toMatchObject({
      PORT: 3333,
      ACCESS_TOKEN_TTL_SECONDS: 900,
      REFRESH_TOKEN_TTL_DAYS: 30,
    });
  });

  it('refuses a short JWT secret', () => {
    expect(() => loadConfig({ DATABASE_URL: 'postgresql://x', JWT_SECRET: 'short' })).toThrow(
      /JWT_SECRET/,
    );
  });
});
