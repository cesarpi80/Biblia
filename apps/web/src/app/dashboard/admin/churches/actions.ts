'use server';

import { churchStatusSchema, setChurchStatusInputSchema } from '@bibleapp/shared';
import { redirect } from 'next/navigation';
import { apiRequest } from '@/lib/api';
import { authOption } from '@/lib/panel';

export async function setChurchStatusAction(formData: FormData): Promise<void> {
  const from = churchStatusSchema.safeParse(formData.get('from'));
  const back = `/dashboard/admin/churches?status=${from.success ? from.data : 'pending'}`;
  const input = setChurchStatusInputSchema.safeParse({ status: formData.get('status') });
  const id = formData.get('id');
  if (!input.success || typeof id !== 'string') redirect(`${back}&error=errors.validation`);
  const result = await apiRequest(`/admin/churches/${encodeURIComponent(id)}/status`, {
    method: 'POST',
    body: input.data,
    ...(await authOption()),
  });
  redirect(result.ok ? `${back}&done=1` : `${back}&error=${result.error.code}`);
}
