'use server';

import { monthKeySchema, monthlyBookInputSchema } from '@bibleapp/shared';
import { redirect } from 'next/navigation';
import { apiRequest } from '@/lib/api';
import { authOption } from '@/lib/panel';

const BACK = '/dashboard/admin/monthly-book';

export async function setMonthlyBookAction(formData: FormData): Promise<void> {
  const month = monthKeySchema.safeParse(formData.get('month'));
  const input = monthlyBookInputSchema.safeParse({ bookCode: formData.get('bookCode') });
  if (!month.success) redirect(`${BACK}?error=validation.monthInvalid`);
  if (!input.success) redirect(`${BACK}?error=errors.validation`);
  const result = await apiRequest(`/admin/monthly-books/${month.data}`, {
    method: 'PUT',
    body: input.data,
    ...(await authOption()),
  });
  redirect(result.ok ? `${BACK}?done=1` : `${BACK}?error=${result.error.code}`);
}

export async function removeMonthlyBookAction(formData: FormData): Promise<void> {
  const month = monthKeySchema.safeParse(formData.get('month'));
  if (!month.success) redirect(`${BACK}?error=validation.monthInvalid`);
  const result = await apiRequest(`/admin/monthly-books/${month.data}`, {
    method: 'DELETE',
    ...(await authOption()),
  });
  redirect(result.ok ? `${BACK}?done=1` : `${BACK}?error=${result.error.code}`);
}
