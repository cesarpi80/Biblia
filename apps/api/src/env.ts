import { z } from 'zod';

/** Empty strings in .env count as "not set". */
const optionalString = z
  .string()
  .optional()
  .transform((value) => (value?.trim() ? value.trim() : undefined));

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    /** Reverse proxies in front of the API (1 behind Caddy); rate limits then key on the client IP. */
    TRUST_PROXY: z.coerce.number().int().min(0).max(3).default(0),
    DATABASE_URL: z.string().min(1),
    JWT_ACCESS_SECRET: z.string().min(32),
    JWT_REFRESH_SECRET: z.string().min(32),
    /** 32-byte key (64 hex) for data encrypted at rest: journal answers, private prayers. */
    DATA_ENCRYPTION_KEY: z.string().regex(/^[0-9a-fA-F]{64}$/),
    BIBLE_API_MONTHLY_HARD_LIMIT: z.coerce.number().int().positive().default(4500),
    // API.Bible may be left unconfigured; the sync then records a skipped run.
    API_BIBLE_KEY: optionalString,
    API_BIBLE_BASE_URL: optionalString
      .transform((value) => value ?? 'https://rest.api.bible/v1')
      .pipe(z.url()),
    API_BIBLE_ID_RVR1960: optionalString,
    // Serves Spanish only while API_BIBLE_ID_RVR1960 is empty (bible-sync/versions.ts).
    API_BIBLE_ID_RVR1909: optionalString,
    API_BIBLE_ID_KJV: optionalString,
    /** Public URL of the web panel, used in emails. */
    WEB_URL: optionalString.transform((value) => value ?? 'http://localhost:3000').pipe(z.url()),
    // Outgoing email (church approval). Without SMTP_HOST, emails are only logged.
    SMTP_HOST: optionalString,
    SMTP_PORT: z.coerce.number().int().positive().default(587),
    SMTP_USER: optionalString,
    SMTP_PASS: optionalString,
    SMTP_FROM: optionalString,
    // YouTube Data API key, server only: resolves channel addresses to channel ids.
    YOUTUBE_API_KEY: optionalString,
    // S3-compatible storage for logos and announcement images; uploads are off without it.
    S3_ENDPOINT: optionalString,
    S3_REGION: optionalString.transform((value) => value ?? 'us-east-1'),
    S3_BUCKET: optionalString,
    S3_ACCESS_KEY: optionalString,
    S3_SECRET_KEY: optionalString,
    // Expo push service; optional unless "enhanced security" is enabled in the Expo project.
    EXPO_ACCESS_TOKEN: optionalString,
    // Legal pages linked from sign-up and the profile, and where pilot feedback goes.
    PRIVACY_URL: optionalString.pipe(z.url().optional()),
    TERMS_URL: optionalString.pipe(z.url().optional()),
    FEEDBACK_EMAIL: optionalString.pipe(z.email().optional()),
    FEATURE_GIVING_LINK: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
  })
  .refine((env) => env.JWT_ACCESS_SECRET !== env.JWT_REFRESH_SECRET, {
    message: 'JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must differ',
    path: ['JWT_REFRESH_SECRET'],
  });

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const fields = result.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Invalid environment variables: ${fields}`);
  }
  return result.data;
}
