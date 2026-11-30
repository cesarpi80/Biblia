'use server';

import { crisisResourceInputSchema } from '@bibleapp/shared';
import { redirect } from 'next/navigation';
import { apiRequest } from '@/lib/api';
import { authOption } from '@/lib/panel';

const BACK = '/dashboard/admin/crisis';

function firstIssue(error: { issues: { message: string }[] }): string {
  const message = error.issues[0]?.message ?? 'errors.validation';
  return message.startsWith('validation.') ? message : 'errors.validation';
}

export async function saveCrisisResourceAction(formData: FormData): Promise<void> {
  const input = crisisResourceInputSchema.safeParse({
    country: formData.get('country'),
    name: formData.get('name'),
    phone: formData.get('phone'),
    url: formData.get('url'),
  });
  if (!input.success) redirect(`${BACK}?error=${firstIssue(input.error)}`);
  const id = formData.get('id');
  const result = await apiRequest(
    typeof id === 'string' && id
      ? `/admin/crisis-resources/${encodeURIComponent(id)}`
      : '/admin/crisis-resources',
    {
      method: typeof id === 'string' && id ? 'PUT' : 'POST',
      body: input.data,
      ...(await authOption()),
    },
  );
  redirect(result.ok ? `${BACK}?done=1` : `${BACK}?error=${result.error.code}`);
}

export async function deleteCrisisResourceAction(formData: FormData): Promise<void> {
  const id = formData.get('id');
  if (typeof id !== 'string') redirect(`${BACK}?error=errors.validation`);
  const result = await apiRequest(`/admin/crisis-resources/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    ...(await authOption()),
  });
  redirect(result.ok ? `${BACK}?done=1` : `${BACK}?error=${result.error.code}`);
}
