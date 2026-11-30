import { z } from 'zod';

export const countryCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2}$/, 'validation.countryInvalid');

export const crisisResourceInputSchema = z
  .object({
    country: countryCodeSchema,
    name: z.string().trim().min(1, 'validation.required').max(120, 'validation.tooLong'),
    phone: z
      .string()
      .trim()
      .max(40, 'validation.tooLong')
      .nullable()
      .transform((value) => value || null),
    url: z
      .union([z.url('validation.urlInvalid').max(500, 'validation.tooLong'), z.literal('')])
      .nullable()
      .transform((value) => value || null),
  })
  .refine((value) => value.phone !== null || value.url !== null, {
    message: 'validation.phoneOrUrl',
    path: ['phone'],
  });
export type CrisisResourceInput = z.infer<typeof crisisResourceInputSchema>;

export const crisisResourceSchema = z.object({
  id: z.uuid(),
  country: z.string(),
  name: z.string(),
  phone: z.string().nullable(),
  url: z.string().nullable(),
});
export type CrisisResource = z.infer<typeof crisisResourceSchema>;

export const crisisQuerySchema = z.object({ country: countryCodeSchema.optional() });

/** GET /crisis: human help before any study (CLAUDE.md section 7). */
export const crisisResponseSchema = z.object({
  /** Country used: the church's, else the one the device reported. */
  country: z.string().nullable(),
  resources: z.array(crisisResourceSchema),
  /** The user's church, so they can reach their pastor. */
  church: z.object({ name: z.string(), contactEmail: z.string() }).nullable(),
});
export type CrisisResponse = z.infer<typeof crisisResponseSchema>;

export const adminCrisisResponseSchema = z.object({ items: z.array(crisisResourceSchema) });
