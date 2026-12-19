import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { apiErrorSchema, userSchema } from '@medscan/shared';
import type { AuthService } from '../services/auth-service.js';

export const meRoutes: FastifyPluginAsyncZod<{ auth: AuthService }> = async (app, { auth }) => {
  app.get(
    '/me',
    {
      onRequest: [app.authenticate],
      schema: {
        tags: ['account'],
        summary: 'The logged-in user',
        security: [{ bearerAuth: [] }],
        response: { 200: userSchema, 401: apiErrorSchema },
      },
    },
    async (request) => auth.getUser(request.user.sub),
  );
};
