import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { AllProvidersFailedError, type ExtractorChain } from '@medscan/ai';
import {
  apiErrorSchema,
  lowConfidenceFields,
  scanQuerySchema,
  scanResponseSchema,
  type Locale,
} from '@medscan/shared';
import type { Db } from '../lib/db.js';
import { badRequest, HttpError } from '../lib/errors.js';
import { detectImageType } from '../lib/image.js';

export interface ScanRoutesOptions {
  db: Db;
  extractor: ExtractorChain;
  rateLimitPerHour: number;
}

export const scanRoutes: FastifyPluginAsyncZod<ScanRoutesOptions> = async (
  app,
  { db, extractor, rateLimitPerHour },
) => {
  app.post(
    '/scan',
    {
      onRequest: [app.authenticate],
      config: {
        // Per user, after authentication: each scan costs money
        rateLimit: {
          max: rateLimitPerHour,
          timeWindow: '1 hour',
          hook: 'preHandler',
          keyGenerator: (request) => request.user?.sub ?? request.ip,
        },
      },
      schema: {
        tags: ['scan'],
        summary: 'Read a photo of a prescription, medicine box or pharmacy label',
        description:
          'multipart/form-data with one file field named "image" (JPEG, PNG or WebP). ' +
          'The image is processed in memory and never stored.',
        security: [{ bearerAuth: [] }],
        querystring: scanQuerySchema,
        response: {
          200: scanResponseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          413: apiErrorSchema,
          415: apiErrorSchema,
          429: apiErrorSchema,
          502: apiErrorSchema,
        },
      },
    },
    async (request) => {
      if (!request.isMultipart()) throw badRequest('Send the image as multipart/form-data');
      const file = await request.file();
      if (!file || file.fieldname !== 'image') throw badRequest('Missing file field "image"');

      // Throws 413 when the file is above the limit
      const image = await file.toBuffer();
      const mimeType = detectImageType(image);
      if (!mimeType) throw new HttpError(415, 'Only JPEG, PNG and WebP images are accepted');

      const user = await db.user.findUniqueOrThrow({
        where: { id: request.user.sub },
        select: { id: true, locale: true },
      });

      let outcome;
      try {
        outcome = await extractor.extract({
          image,
          mimeType,
          language: request.query.language ?? (user.locale as Locale),
          documentType: request.query.documentType,
        });
      } catch (err) {
        if (err instanceof AllProvidersFailedError) {
          request.log.error({ attempts: err.attempts }, 'Every AI provider failed');
          throw new HttpError(502, 'The reading service is unavailable, try again in a moment');
        }
        throw err;
      }

      if (outcome.failed.length > 0) {
        request.log.warn({ failed: outcome.failed }, 'AI fallback used');
      }

      const scan = await db.scan.create({
        data: {
          userId: user.id,
          provider: outcome.provider,
          model: outcome.model,
          promptVersion: outcome.promptVersion,
          documentType: outcome.result.documentType,
          medicationCount: outcome.result.medications.length,
          latencyMs: outcome.latencyMs,
          fallbackCount: outcome.failed.length,
        },
      });

      return {
        scanId: scan.id,
        result: outcome.result,
        lowConfidence: lowConfidenceFields(outcome.result),
        provider: outcome.provider,
        model: outcome.model,
        promptVersion: outcome.promptVersion,
        latencyMs: outcome.latencyMs,
      };
    },
  );
};
