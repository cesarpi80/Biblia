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
    API_BIBLE_ID_KJV: optionalString,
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
