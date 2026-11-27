import type { ApiError, ApiErrorCode } from '@bibleapp/shared';
import type { FastifyError, FastifyInstance } from 'fastify';
import { hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod';
import { AppError } from '../errors';

const CODE_BY_STATUS: Partial<Record<number, ApiErrorCode>> = {
  400: 'errors.validation',
  401: 'errors.unauthorized',
  403: 'errors.forbidden',
  404: 'errors.notFound',
  429: 'errors.rateLimited',
};

function fieldPath(instancePath: string): string {
  return instancePath.replace(/^\//, '').replaceAll('/', '.') || '_';
}

/** Every error leaves the API as `{ error: { code } }`, where code is an i18n key. */
export function registerErrorHandling(app: FastifyInstance): void {
  app.setErrorHandler((error: FastifyError, request, reply) => {
    if (hasZodFastifySchemaValidationErrors(error)) {
      const fields: Record<string, string> = {};
      for (const issue of error.validation) {
        fields[fieldPath(issue.instancePath)] ??= issue.message ?? 'errors.validation';
      }
      const body: ApiError = { error: { code: 'errors.validation', fields } };
      return reply.status(400).send(body);
    }

    if (error instanceof AppError) {
      const body: ApiError = {
        error: { code: error.code, ...(error.issues ? { issues: error.issues } : {}) },
      };
      return reply.status(error.statusCode).send(body);
    }

    const status = error.statusCode ?? 500;
    if (status >= 500) {
      request.log.error({ err: error }, 'unhandled error');
      const body: ApiError = { error: { code: 'errors.internal' } };
      return reply.status(500).send(body);
    }

    const body: ApiError = { error: { code: CODE_BY_STATUS[status] ?? 'errors.validation' } };
    return reply.status(status).send(body);
  });

  app.setNotFoundHandler((_request, reply) => {
    const body: ApiError = { error: { code: 'errors.notFound' } };
    return reply.status(404).send(body);
  });
}
