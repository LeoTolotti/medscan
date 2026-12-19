import fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { createExtractorChain, type ExtractorChain } from '@medscan/ai';
import type { Config } from './config.js';
import type { Db } from './lib/db.js';
import { authPlugin } from './plugins/auth.js';
import { errorHandler } from './plugins/error-handler.js';
import { authRoutes } from './routes/auth.js';
import { healthRoutes } from './routes/health.js';
import { meRoutes } from './routes/me.js';
import { scanRoutes } from './routes/scan.js';
import { createAuthService } from './services/auth-service.js';

export interface BuildAppOptions {
  config: Config;
  db: Db;
  /** Max requests per minute per IP on /auth/*. */
  authRateLimitMax?: number;
  /** AI provider chain; built from the AI_* environment variables when not given. */
  extractor?: ExtractorChain;
}

export async function buildApp({ config, db, authRateLimitMax = 10, extractor }: BuildAppOptions) {
  const app = fastify({
    logger:
      config.LOG_LEVEL === 'silent'
        ? false
        : {
            level: config.LOG_LEVEL,
            // Never log credentials or tokens
            redact: ['req.headers.authorization', 'req.body.password', 'req.body.refreshToken'],
          },
    bodyLimit: 1024 * 1024,
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler(errorHandler);

  await app.register(helmet);
  await app.register(cors, {
    origin: config.CORS_ORIGIN === '*' ? true : config.CORS_ORIGIN.split(',').map((o) => o.trim()),
  });
  await app.register(rateLimit, { global: false });
  await app.register(multipart, {
    limits: { fileSize: config.SCAN_MAX_BYTES, files: 1, fields: 5, parts: 6 },
    throwFileSizeLimit: true,
  });

  await app.register(swagger, {
    openapi: {
      info: { title: 'MedScan API', version: '0.1.0' },
      components: {
        securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
      },
    },
    transform: jsonSchemaTransform,
  });
  await app.register(swaggerUi, { routePrefix: '/docs' });

  await app.register(authPlugin, {
    secret: config.JWT_SECRET,
    accessTokenTtlSeconds: config.ACCESS_TOKEN_TTL_SECONDS,
  });

  const auth = createAuthService({
    db,
    app,
    accessTokenTtlSeconds: config.ACCESS_TOKEN_TTL_SECONDS,
    refreshTokenTtlDays: config.REFRESH_TOKEN_TTL_DAYS,
  });

  await app.register(healthRoutes, { db });
  await app.register(authRoutes, { auth, rateLimitMax: authRateLimitMax });
  await app.register(meRoutes, { auth });
  await app.register(scanRoutes, {
    db,
    extractor:
      extractor ??
      createExtractorChain({
        provider: config.AI_PROVIDER,
        model: config.AI_MODEL,
        fallback: config.AI_FALLBACK,
        anthropicApiKey: config.ANTHROPIC_API_KEY,
        ollamaHost: config.OLLAMA_HOST,
        timeoutMs: config.AI_TIMEOUT_MS,
      }),
    rateLimitPerHour: config.SCAN_RATE_LIMIT_PER_HOUR,
  });

  return app;
}
