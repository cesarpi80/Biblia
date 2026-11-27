import type { ApiErrorCode } from '@bibleapp/shared';

/** Expected, user-facing failure. The code is an i18n key the client translates. */
export class AppError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: ApiErrorCode,
  ) {
    super(code);
    this.name = 'AppError';
  }
}

export const unauthorized = (): AppError => new AppError(401, 'errors.unauthorized');
export const forbidden = (): AppError => new AppError(403, 'errors.forbidden');
