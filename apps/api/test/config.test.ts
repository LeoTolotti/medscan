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

  it('reads the AI configuration and ignores empty variables', () => {
    const config = loadConfig({
      DATABASE_URL: 'postgresql://x',
      JWT_SECRET: 'a'.repeat(32),
      AI_PROVIDER: 'ollama',
      AI_MODEL: '',
      AI_FALLBACK: 'mock',
    });
    expect(config).toMatchObject({ AI_PROVIDER: 'ollama', AI_FALLBACK: ['mock'] });
    expect(config.AI_MODEL).toBeUndefined();
  });

  it('rejects an unknown fallback provider', () => {
    expect(() =>
      loadConfig({
        DATABASE_URL: 'postgresql://x',
        JWT_SECRET: 'a'.repeat(32),
        AI_FALLBACK: 'gpt',
      }),
    ).toThrow(/Unknown AI provider/);
  });

  it('refuses a short JWT secret', () => {
    expect(() => loadConfig({ DATABASE_URL: 'postgresql://x', JWT_SECRET: 'short' })).toThrow(
      /JWT_SECRET/,
    );
  });
});
