'use server';

import {
  type ApiErrorCode,
  authResponseSchema,
  localeSchema,
  loginInputSchema,
  registerInputSchema,
} from '@bibleapp/shared';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { z } from 'zod';
import { apiRequest } from '@/lib/api';
import { getLocale } from '@/lib/i18n';
import { clearSession, saveSession } from '@/lib/session';
import { LOCALE_COOKIE } from '@/lib/session-cookies';

export interface FormState {
  /** i18n key of a form-level error. */
  error?: ApiErrorCode;
  /** i18n keys of field errors, keyed by field name. */
  fields?: Record<string, string>;
  /** Values to keep in the form after a failed submit (never the password). */
  values?: Record<string, string>;
}

function fieldErrors(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join('.') || '_';
    fields[key] ??= issue.message;
  }
  return fields;
}

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === 'string' ? value : '';
}

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { email: text(formData, 'email') };
  const input = loginInputSchema.safeParse({ ...values, password: text(formData, 'password') });
  if (!input.success) return { fields: fieldErrors(input.error), values };

  const result = await apiRequest('/auth/login', {
    method: 'POST',
    body: input.data,
    schema: authResponseSchema,
  });
  if (!result.ok) return { error: result.error.code, fields: result.error.fields, values };

  await saveSession(result.data.tokens);
  redirect('/dashboard');
}

export async function registerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { email: text(formData, 'email'), displayName: text(formData, 'displayName') };
  const input = registerInputSchema.safeParse({
    ...values,
    password: text(formData, 'password'),
    locale: await getLocale(),
    ageConfirmed: formData.get('ageConfirmed') === 'on',
  });
  if (!input.success) return { fields: fieldErrors(input.error), values };

  const result = await apiRequest('/auth/register', {
    method: 'POST',
    body: input.data,
    schema: authResponseSchema,
  });
  if (!result.ok) return { error: result.error.code, fields: result.error.fields, values };

  await saveSession(result.data.tokens);
  redirect('/dashboard');
}

export async function logoutAction(): Promise<void> {
  const refreshToken = await clearSession();
  if (refreshToken) {
    await apiRequest('/auth/logout', { method: 'POST', body: { refreshToken } });
  }
  redirect('/login');
}

export async function setLocaleAction(formData: FormData): Promise<void> {
  const locale = localeSchema.safeParse(formData.get('locale'));
  if (!locale.success) return;
  (await cookies()).set(LOCALE_COOKIE, locale.data, {
    path: '/',
    sameSite: 'lax',
    maxAge: 365 * 24 * 60 * 60,
  });
}
