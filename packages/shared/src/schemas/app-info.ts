import { z } from 'zod';

/**
 * Public facts about this installation, read before sign-in: the legal pages
 * linked from sign-up and the profile (CLAUDE.md section 13) and where pilot
 * feedback goes. Each one is null until the server is configured.
 */
export const appInfoResponseSchema = z.object({
  privacyUrl: z.url().nullable(),
  termsUrl: z.url().nullable(),
  feedbackEmail: z.email().nullable(),
});
export type AppInfo = z.infer<typeof appInfoResponseSchema>;
