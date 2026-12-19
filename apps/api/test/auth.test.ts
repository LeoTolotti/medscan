import { describe, expect, it } from 'vitest';
import { authResponseSchema, authTokensSchema } from '@medscan/shared';
import { TEST_PASSWORD, uniqueEmail, useTestApp } from './helpers.js';

const ctx = useTestApp();

async function register(email = uniqueEmail(), password = TEST_PASSWORD) {
  const res = await ctx.app.inject({
    method: 'POST',
    url: '/auth/register',
    payload: { email, password, locale: 'pt' },
  });
  return { res, body: authResponseSchema.parse(res.json()), email };
}

describe('POST /auth/register', () => {
  it('creates the account and returns tokens', async () => {
    const { res, body, email } = await register();

    expect(res.statusCode).toBe(201);
    expect(body.user.email).toBe(email);
    expect(body.user.locale).toBe('pt');
    expect(body.expiresIn).toBe(15 * 60);
    expect(body.refreshToken.length).toBeGreaterThanOrEqual(43);
  });

  it('stores an argon2id hash and only the hash of the refresh token', async () => {
    const { body } = await register();

    const user = await ctx.db.user.findUniqueOrThrow({ where: { id: body.user.id } });
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
    expect(user.passwordHash).not.toContain(TEST_PASSWORD);

    const sessions = await ctx.db.session.findMany({ where: { userId: body.user.id } });
    expect(sessions).toHaveLength(1);
    expect(sessions[0]!.refreshTokenHash).not.toBe(body.refreshToken);
  });

  it('normalizes the email', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email: '  Mixed@Case.COM ', password: TEST_PASSWORD },
    });
    expect(res.json().user.email).toBe('mixed@case.com');
  });

  it('rejects a duplicate email with 409', async () => {
    const { email } = await register();
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email, password: TEST_PASSWORD },
    });
    expect(res.statusCode).toBe(409);
  });

  it('rejects invalid input with 400 and field details', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email: 'not-an-email', password: 'short' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({
      error: 'Bad Request',
      message: 'Request validation failed',
    });
    expect(res.json().details.length).toBeGreaterThanOrEqual(2);
  });
});

describe('POST /auth/login', () => {
  it('logs in with the right password', async () => {
    const { email } = await register();
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email, password: TEST_PASSWORD },
    });
    expect(res.statusCode).toBe(200);
    expect(authResponseSchema.parse(res.json()).user.email).toBe(email);
  });

  it('answers the same 401 for a wrong password and an unknown email', async () => {
    const { email } = await register();
    const wrong = await ctx.app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email, password: 'wrong password here' },
    });
    const unknown = await ctx.app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'nobody@example.com', password: TEST_PASSWORD },
    });
    expect(wrong.statusCode).toBe(401);
    expect(unknown.statusCode).toBe(401);
    expect(wrong.json().message).toBe(unknown.json().message);
  });
});

describe('GET /me', () => {
  it('returns the user for a valid access token', async () => {
    const { body } = await register();
    const res = await ctx.app.inject({
      method: 'GET',
      url: '/me',
      headers: { authorization: `Bearer ${body.accessToken}` },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(body.user);
  });

  it('rejects a missing or forged token', async () => {
    const missing = await ctx.app.inject({ method: 'GET', url: '/me' });
    const forged = await ctx.app.inject({
      method: 'GET',
      url: '/me',
      headers: { authorization: 'Bearer abc.def.ghi' },
    });
    expect(missing.statusCode).toBe(401);
    expect(forged.statusCode).toBe(401);
  });
});

describe('POST /auth/refresh', () => {
  it('rotates the refresh token', async () => {
    const { body } = await register();
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: body.refreshToken },
    });
    expect(res.statusCode).toBe(200);
    const tokens = authTokensSchema.parse(res.json());
    expect(tokens.refreshToken).not.toBe(body.refreshToken);

    const me = await ctx.app.inject({
      method: 'GET',
      url: '/me',
      headers: { authorization: `Bearer ${tokens.accessToken}` },
    });
    expect(me.statusCode).toBe(200);
  });

  it('revokes every session when a rotated token is reused', async () => {
    const { body } = await register();
    const first = await ctx.app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: body.refreshToken },
    });
    const newToken = first.json().refreshToken as string;

    // The old token shows up again: it must have leaked
    const reuse = await ctx.app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: body.refreshToken },
    });
    expect(reuse.statusCode).toBe(401);

    // ...so the legitimate new token stops working too
    const afterReuse = await ctx.app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: newToken },
    });
    expect(afterReuse.statusCode).toBe(401);
  });

  it('rejects an unknown token', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: 'x'.repeat(43) },
    });
    expect(res.statusCode).toBe(401);
  });

  it('rejects an expired token', async () => {
    const { body } = await register();
    await ctx.db.session.updateMany({
      where: { userId: body.user.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: body.refreshToken },
    });
    expect(res.statusCode).toBe(401);
  });
});

describe('POST /auth/logout', () => {
  it('revokes the refresh token and is idempotent', async () => {
    const { body } = await register();
    for (let i = 0; i < 2; i++) {
      const res = await ctx.app.inject({
        method: 'POST',
        url: '/auth/logout',
        payload: { refreshToken: body.refreshToken },
      });
      expect(res.statusCode).toBe(204);
    }
    const refresh = await ctx.app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: body.refreshToken },
    });
    expect(refresh.statusCode).toBe(401);
  });
});
