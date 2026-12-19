import type { FastifyInstance } from 'fastify';
import type { AuthResponse, AuthTokens, Locale, User } from '@medscan/shared';
import type { Db } from '../lib/db.js';
import { conflict, unauthorized } from '../lib/errors.js';
import { getDummyHash, hashPassword, verifyPassword } from '../lib/password.js';
import { generateRefreshToken, hashToken } from '../lib/tokens.js';

const INVALID_LOGIN = 'Invalid email or password';
const INVALID_REFRESH = 'Invalid or expired refresh token';

interface DbUser {
  id: string;
  email: string;
  locale: string;
  createdAt: Date;
}

export function toPublicUser(user: DbUser): User {
  return {
    id: user.id,
    email: user.email,
    locale: user.locale as Locale,
    createdAt: user.createdAt.toISOString(),
  };
}

export interface AuthServiceOptions {
  db: Db;
  app: FastifyInstance;
  accessTokenTtlSeconds: number;
  refreshTokenTtlDays: number;
}

export function createAuthService({
  db,
  app,
  accessTokenTtlSeconds,
  refreshTokenTtlDays,
}: AuthServiceOptions) {
  const refreshExpiry = () => new Date(Date.now() + refreshTokenTtlDays * 24 * 60 * 60 * 1000);

  async function issueTokens(
    userId: string,
    sessionId: string,
    refreshToken: string,
  ): Promise<AuthTokens> {
    const accessToken = app.jwt.sign({ sub: userId, sid: sessionId });
    return { accessToken, expiresIn: accessTokenTtlSeconds, refreshToken };
  }

  async function startSession(userId: string): Promise<AuthTokens> {
    const refreshToken = generateRefreshToken();
    const session = await db.session.create({
      data: { userId, refreshTokenHash: hashToken(refreshToken), expiresAt: refreshExpiry() },
    });
    return issueTokens(userId, session.id, refreshToken);
  }

  return {
    async register(input: {
      email: string;
      password: string;
      locale: Locale;
    }): Promise<AuthResponse> {
      const existing = await db.user.findUnique({ where: { email: input.email } });
      if (existing) throw conflict('An account with this email already exists');

      const user = await db.user.create({
        data: {
          email: input.email,
          passwordHash: await hashPassword(input.password),
          locale: input.locale,
        },
      });
      return { user: toPublicUser(user), ...(await startSession(user.id)) };
    },

    async login(input: { email: string; password: string }): Promise<AuthResponse> {
      const user = await db.user.findUnique({ where: { email: input.email } });
      // Verify against a dummy hash when there is no password so timing does not reveal the account
      const ok = await verifyPassword(user?.passwordHash ?? (await getDummyHash()), input.password);
      if (!user || !user.passwordHash || !ok) throw unauthorized(INVALID_LOGIN);

      return { user: toPublicUser(user), ...(await startSession(user.id)) };
    },

    /**
     * Rotates the refresh token: the old one is revoked and a new session replaces it.
     * Presenting an already rotated token means it leaked, so every session of the user is revoked.
     */
    async refresh(refreshToken: string): Promise<AuthTokens> {
      const session = await db.session.findUnique({
        where: { refreshTokenHash: hashToken(refreshToken) },
      });
      if (!session) throw unauthorized(INVALID_REFRESH);

      if (session.revokedAt) {
        if (session.replacedById) {
          await db.session.updateMany({
            where: { userId: session.userId, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        }
        throw unauthorized(INVALID_REFRESH);
      }
      if (session.expiresAt <= new Date()) throw unauthorized(INVALID_REFRESH);

      const newToken = generateRefreshToken();
      const rotated = await db.$transaction(async (tx) => {
        const next = await tx.session.create({
          data: {
            userId: session.userId,
            refreshTokenHash: hashToken(newToken),
            expiresAt: refreshExpiry(),
          },
        });
        // Conditional update: if a concurrent request already rotated this token, nothing matches
        const claimed = await tx.session.updateMany({
          where: { id: session.id, revokedAt: null },
          data: { revokedAt: new Date(), replacedById: next.id },
        });
        if (claimed.count !== 1) throw unauthorized(INVALID_REFRESH);
        return next;
      });

      return issueTokens(session.userId, rotated.id, newToken);
    },

    /** Idempotent: unknown or already revoked tokens are ignored. */
    async logout(refreshToken: string): Promise<void> {
      await db.session.updateMany({
        where: { refreshTokenHash: hashToken(refreshToken), revokedAt: null },
        data: { revokedAt: new Date() },
      });
    },

    async getUser(userId: string): Promise<User> {
      const user = await db.user.findUnique({ where: { id: userId } });
      if (!user) throw unauthorized('Account no longer exists');
      return toPublicUser(user);
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
