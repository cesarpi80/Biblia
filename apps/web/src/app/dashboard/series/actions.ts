'use server';

import {
  type ApiError,
  createSeriesInputSchema,
  editorSaveDocumentSchema,
  editorSeriesResponseSchema,
  type EditorSeriesResponse,
  type SeriesDocument,
} from '@bibleapp/shared';
import { redirect } from 'next/navigation';
import { apiRequest } from '@/lib/api';
import { getAccessToken } from '@/lib/session';

export type EditorActionResult =
  { ok: true; series: EditorSeriesResponse } | { ok: false; error: ApiError['error'] };

async function auth() {
  const accessToken = await getAccessToken();
  return accessToken ? { accessToken } : {};
}

export async function createSeriesAction(formData: FormData): Promise<void> {
  const input = createSeriesInputSchema.safeParse({
    topicId: formData.get('topicId'),
    track: formData.get('track'),
  });
  if (!input.success) redirect('/dashboard/series?error=errors.validation');
  const result = await apiRequest('/editor/series', {
    method: 'POST',
    body: input.data,
    schema: editorSeriesResponseSchema,
    ...(await auth()),
  });
  if (!result.ok) redirect(`/dashboard/series?error=${result.error.code}`);
  redirect(`/dashboard/series/${result.data.id}`);
}

export async function saveSeriesAction(
  id: string,
  document: SeriesDocument,
): Promise<EditorActionResult> {
  const body = editorSaveDocumentSchema.safeParse(document);
  if (!body.success) return { ok: false, error: { code: 'errors.validation' } };
  const result = await apiRequest(`/editor/series/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: body.data,
    schema: editorSeriesResponseSchema,
    ...(await auth()),
  });
  return result.ok ? { ok: true, series: result.data } : { ok: false, error: result.error };
}

export async function changeStatusAction(
  id: string,
  action: 'publish' | 'unpublish',
): Promise<EditorActionResult> {
  const result = await apiRequest(`/editor/series/${encodeURIComponent(id)}/${action}`, {
    method: 'POST',
    schema: editorSeriesResponseSchema,
    ...(await auth()),
  });
  return result.ok ? { ok: true, series: result.data } : { ok: false, error: result.error };
}

export async function deleteSeriesAction(id: string): Promise<EditorActionResult | undefined> {
  const result = await apiRequest(`/editor/series/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    ...(await auth()),
  });
  if (!result.ok) return { ok: false, error: result.error };
  redirect('/dashboard/series');
}
