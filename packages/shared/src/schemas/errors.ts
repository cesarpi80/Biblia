import { z } from 'zod';
import { seriesIssueSchema } from './studies';

/** API error codes double as i18n keys under `errors.*`. */
export const API_ERROR_CODES = [
  'errors.validation',
  'errors.emailTaken',
  'errors.invalidCredentials',
  'errors.unauthorized',
  'errors.forbidden',
  'errors.notFound',
  'errors.rateLimited',
  'errors.internal',
  'errors.conflict',
  'errors.seriesInvalid',
  'errors.churchMonthlyLimit',
  'errors.bibleBudgetExceeded',
  'errors.contentBlocked',
  'errors.joinCodeInvalid',
  'errors.alreadyInChurch',
  'errors.lastPastor',
  'errors.churchNotApproved',
  'errors.storageUnavailable',
  'errors.youtubeChannelNotFound',
  'errors.youtubeUnavailable',
  'errors.wrongPassword',
  'errors.monthInPast',
  'errors.monthlyPlan_noBooks',
  'errors.monthlyPlan_tooManyBooks',
  'errors.monthlyPlan_repeatedBook',
  'errors.monthlyPlan_tooLong',
  'errors.readingNotOpen',
  'errors.summaryInvalid',
  'errors.summaryNotOpen',
] as const;
export const apiErrorCodeSchema = z.enum(API_ERROR_CODES);
export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>;

export const apiErrorSchema = z.object({
  error: z.object({
    code: apiErrorCodeSchema,
    /** Field-level validation messages (i18n keys), keyed by field path. */
    fields: z.record(z.string(), z.string()).optional(),
    /** Series rule violations when publishing (errors.seriesInvalid). */
    issues: z.array(seriesIssueSchema).optional(),
  }),
});
export type ApiError = z.infer<typeof apiErrorSchema>;
