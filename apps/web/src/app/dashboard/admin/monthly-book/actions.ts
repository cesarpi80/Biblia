'use server';

import {
  adminSummaryResponseSchema,
  type AdminSummaryResponse,
  type ApiError,
  monthKeySchema,
  monthlyPlanInputSchema,
  type SummaryDocument,
  summaryDocumentSchema,
} from '@bibleapp/shared';
import { redirect } from 'next/navigation';
import { apiRequest } from '@/lib/api';
import { authOption } from '@/lib/panel';

const BACK = '/dashboard/admin/monthly-book';

export async function setMonthlyBookAction(formData: FormData): Promise<void> {
  const month = monthKeySchema.safeParse(formData.get('month'));
  const input = monthlyPlanInputSchema.safeParse({ books: formData.getAll('books') });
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

export type SummaryActionResult =
  { ok: true; summary: AdminSummaryResponse } | { ok: false; error: ApiError['error'] };

export async function saveSummaryAction(
  month: string,
  document: SummaryDocument,
): Promise<SummaryActionResult> {
  const key = monthKeySchema.safeParse(month);
  const body = summaryDocumentSchema.safeParse(document);
  if (!key.success || !body.success) return { ok: false, error: { code: 'errors.validation' } };
  const result = await apiRequest(`/admin/monthly-books/${key.data}/summary`, {
    method: 'PUT',
    body: body.data,
    schema: adminSummaryResponseSchema,
    ...(await authOption()),
  });
  return result.ok ? { ok: true, summary: result.data } : { ok: false, error: result.error };
}

export async function setSummaryStatusAction(
  month: string,
  action: 'publish' | 'unpublish',
): Promise<SummaryActionResult> {
  const key = monthKeySchema.safeParse(month);
  if (!key.success) return { ok: false, error: { code: 'errors.validation' } };
  const result = await apiRequest(`/admin/monthly-books/${key.data}/summary/${action}`, {
    method: 'POST',
    schema: adminSummaryResponseSchema,
    ...(await authOption()),
  });
  return result.ok ? { ok: true, summary: result.data } : { ok: false, error: result.error };
}
