import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod';
import type { ApiError } from '@medscan/shared';
import { HttpError } from '../lib/errors.js';

const STATUS_NAMES: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  409: 'Conflict',
  413: 'Payload Too Large',
  415: 'Unsupported Media Type',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  502: 'Bad Gateway',
};

function send(reply: FastifyReply, statusCode: number, message: string, details?: unknown) {
  const body: ApiError = {
    statusCode,
    error: STATUS_NAMES[statusCode] ?? 'Error',
    message,
    ...(details === undefined ? {} : { details }),
  };
  return reply.status(statusCode).send(body);
}

export function errorHandler(error: FastifyError, request: FastifyRequest, reply: FastifyReply) {
  if (hasZodFastifySchemaValidationErrors(error)) {
    return send(
      reply,
      400,
      'Request validation failed',
      error.validation.map((issue) => ({
        path: issue.instancePath || issue.params.issue.path?.join('.') || '',
        message: issue.message,
      })),
    );
  }

  if (error instanceof HttpError) {
    return send(reply, error.statusCode, error.message, error.details);
  }

  // Errors raised by Fastify itself or its plugins (rate limit, body too large, bad JSON...)
  if (error.statusCode && error.statusCode >= 400 && error.statusCode < 500) {
    return send(reply, error.statusCode, error.message);
  }

  request.log.error({ err: error }, 'Unhandled error');
  return send(reply, 500, 'Something went wrong');
}
