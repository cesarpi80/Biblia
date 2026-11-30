'use server';

import { authResponseSchema, churchRegistrationInputSchema } from '@bibleapp/shared';
import { redirect } from 'next/navigation';
import type { FormState } from '@/app/actions';
import { apiRequest } from '@/lib/api';
import { getLocale } from '@/lib/i18n';
import { saveSession } from '@/lib/session';

const text = (formData: FormData, name: string): string => {
  const value = formData.get(name);
  return typeof value === 'string' ? value : '';
};

const VALUE_FIELDS = [
  'name',
  'city',
  'country',
  'languageMode',
  'contactEmail',
  'displayName',
  'email',
] as const;

/** Public church sign-up: creates the pastor's account and a pending church. */
export async function registerChurchAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = Object.fromEntries(VALUE_FIELDS.map((name) => [name, text(formData, name)]));
  const input = churchRegistrationInputSchema.safeParse({
    church: {
      name: values.name,
      city: values.city,
      country: values.country,
      languageMode: values.languageMode,
      contactEmail: values.contactEmail,
    },
    pastor: {
      displayName: values.displayName,
      email: values.email,
      password: text(formData, 'password'),
      locale: await getLocale(),
      ageConfirmed: formData.get('ageConfirmed') === 'on',
    },
  });
  if (!input.success) {
    const fields: Record<string, string> = {};
    for (const issue of input.error.issues) {
      // Field names are flat in the form: church.name → name, pastor.email → email.
      const key = String(issue.path[issue.path.length - 1] ?? '_');
      fields[key] ??= issue.message;
    }
    return { fields, values };
  }

  const result = await apiRequest('/churches/register', {
    method: 'POST',
    body: input.data,
    schema: authResponseSchema,
  });
  if (!result.ok) {
    // The API names fields by path (pastor.email); the form uses flat names.
    const fields = Object.fromEntries(
      Object.entries(result.error.fields ?? {}).map(([path, message]) => [
        path.split('.').pop() ?? path,
        message,
      ]),
    );
    return { error: result.error.code, fields, values };
  }
  await saveSession(result.data.tokens);
  redirect('/dashboard');
}
