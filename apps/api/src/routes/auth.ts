import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  apiErrorSchema,
  authResponseSchema,
  authTokensSchema,
  loginBodySchema,
  refreshBodySchema,
  registerBodySchema,
} from '@medscan/shared';
import type { AuthService } from '../services/auth-service.js';

export const authRoutes: FastifyPluginAsyncZod<{
  auth: AuthService;
  rateLimitMax: number;
}> = async (app, { auth, rateLimitMax }) => {
  // Brute-force protection on every auth endpoint
  const config = { rateLimit: { max: rateLimitMax, timeWindow: '1 minute' } };

  app.post(
    '/auth/register',
    {
      config,
      schema: {
        tags: ['auth'],
        summary: 'Create an account with email and password',
        body: registerBodySchema,
        response: { 201: authResponseSchema, 400: apiErrorSchema, 409: apiErrorSchema },
      },
    },
    async (request, reply) => reply.status(201).send(await auth.register(request.body)),
  );

  app.post(
    '/auth/login',
    {
      config,
      schema: {
        tags: ['auth'],
        summary: 'Log in with email and password',
        body: loginBodySchema,
        response: { 200: authResponseSchema, 401: apiErrorSchema },
      },
    },
    async (request) => auth.login(request.body),
  );

  app.post(
    '/auth/refresh',
    {
      config,
      schema: {
        tags: ['auth'],
        summary: 'Exchange a refresh token for new tokens (the old one stops working)',
        body: refreshBodySchema,
        response: { 200: authTokensSchema, 401: apiErrorSchema },
      },
    },
    async (request) => auth.refresh(request.body.refreshToken),
  );

  app.post(
    '/auth/logout',
    {
      config,
      schema: {
        tags: ['auth'],
        summary: 'Revoke a refresh token',
        body: refreshBodySchema,
        response: { 204: z.null() },
      },
    },
    async (request, reply) => {
      await auth.logout(request.body.refreshToken);
      return reply.status(204).send(null);
    },
  );
};
