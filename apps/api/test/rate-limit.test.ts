import { describe, expect, it } from 'vitest';
import { useTestApp } from './helpers.js';

const ctx = useTestApp({ authRateLimitMax: 3 });

describe('auth rate limit', () => {
  it('answers 429 after the limit per minute', async () => {
    const attempt = () =>
      ctx.app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email: 'nobody@example.com', password: 'whatever-password' },
      });

    const codes = [];
    for (let i = 0; i < 4; i++) codes.push((await attempt()).statusCode);

    expect(codes).toEqual([401, 401, 401, 429]);
  });
});
