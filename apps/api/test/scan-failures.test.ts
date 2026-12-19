import { describe, expect, it } from 'vitest';
import { ExtractorChain, type VisionExtractor } from '@medscan/ai';
import { JPEG, multipartBody, registerUser, useTestApp } from './helpers.js';

const down: VisionExtractor = {
  provider: 'anthropic',
  model: 'down',
  extract: async () => {
    throw new Error('HTTP 529');
  },
};

const ctx = useTestApp({
  env: { SCAN_RATE_LIMIT_PER_HOUR: '2' },
  extractor: new ExtractorChain([down], 1000),
});

const scan = (token: string) => {
  const { payload, headers } = multipartBody(JPEG);
  return ctx.app.inject({
    method: 'POST',
    url: '/scan',
    payload,
    headers: { ...headers, authorization: `Bearer ${token}` },
  });
};

describe('POST /scan failures', () => {
  it('answers 502 when every provider fails, then 429 above the hourly limit per user', async () => {
    const { token } = await registerUser(ctx.app);

    const codes = [];
    for (let i = 0; i < 3; i++) codes.push((await scan(token)).statusCode);
    expect(codes).toEqual([502, 502, 429]);

    // The limit is per user: someone else can still scan
    const other = await registerUser(ctx.app);
    expect((await scan(other.token)).statusCode).toBe(502);
  });
});
