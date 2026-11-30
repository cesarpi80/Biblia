import type { ApiErrorCode, SeriesIssue } from '@bibleapp/shared';

/** Expected, user-facing failure. The code is an i18n key the client translates. */
export class AppError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: ApiErrorCode,
    /** Series rule violations, sent with errors.seriesInvalid. */
    readonly issues?: SeriesIssue[],
  ) {
    super(code);
    this.name = 'AppError';
  }
}

export const unauthorized = (): AppError => new AppError(401, 'errors.unauthorized');
export const forbidden = (): AppError => new AppError(403, 'errors.forbidden');
export const notFound = (): AppError => new AppError(404, 'errors.notFound');
