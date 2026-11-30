import { z } from 'zod';
import { localeSchema, roleSchema, trackSchema } from '../enums';

/**
 * Validation messages are i18n keys (see /packages/shared/i18n) so each client
 * translates them in the user's language.
 */
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const DISPLAY_NAME_MAX_LENGTH = 60;

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email('validation.emailInvalid').max(254, 'validation.emailInvalid'));

export const registerInputSchema = z.object({
  email: emailSchema,
  password: z
    .string()
    .min(PASSWORD_MIN_LENGTH, 'validation.passwordTooShort')
    .max(PASSWORD_MAX_LENGTH, 'validation.passwordTooLong'),
  displayName: z
    .string()
    .trim()
    .min(1, 'validation.displayNameRequired')
    .max(DISPLAY_NAME_MAX_LENGTH, 'validation.displayNameTooLong'),
  locale: localeSchema,
  track: trackSchema.optional(),
  /** Minimum age of 13 declared at sign-up. */
  ageConfirmed: z.literal(true, 'validation.ageConfirmationRequired'),
});
export type RegisterInput = z.infer<typeof registerInputSchema>;

export const loginInputSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'validation.passwordRequired').max(PASSWORD_MAX_LENGTH),
});
export type LoginInput = z.infer<typeof loginInputSchema>;

export const refreshInputSchema = z.object({
  refreshToken: z.string().min(1),
});
export type RefreshInput = z.infer<typeof refreshInputSchema>;

export const publicUserSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  displayName: z.string(),
  locale: localeSchema,
  track: trackSchema.nullable(),
  role: roleSchema,
  churchId: z.uuid().nullable(),
  /** Local "HH:MM" for the daily study reminder; null when off. */
  reminderTime: z.string().nullable(),
  timeZone: z.string(),
});
export type PublicUser = z.infer<typeof publicUserSchema>;

export const authTokensSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  /** Seconds until the access token expires. */
  accessTokenExpiresIn: z.number().int().positive(),
});
export type AuthTokens = z.infer<typeof authTokensSchema>;

export const authResponseSchema = z.object({
  user: publicUserSchema,
  tokens: authTokensSchema,
});
export type AuthResponse = z.infer<typeof authResponseSchema>;

export const meResponseSchema = z.object({
  user: publicUserSchema,
});
export type MeResponse = z.infer<typeof meResponseSchema>;

/** DELETE /me: removes the account with its answers and prayer requests. */
export const deleteAccountInputSchema = z.object({
  password: z.string().min(1, 'validation.passwordRequired').max(PASSWORD_MAX_LENGTH),
});
export type DeleteAccountInput = z.infer<typeof deleteAccountInputSchema>;
