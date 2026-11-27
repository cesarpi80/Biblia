import 'server-only';
import { type ApiError, apiErrorSchema } from '@bibleapp/shared';
import type { z } from 'zod';

const API_URL = process.env.API_URL ?? 'http://localhost:4000';

export type ApiResult<T> =
  { ok: true; data: T } | { ok: false; status: number; error: ApiError['error'] };

interface ApiRequestOptions<S extends z.ZodType> {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  accessToken?: string;
  /** Schema of a successful response body; omit for empty responses. */
  schema?: S;
}

/** Server-side call to the bibleapp API. The browser never talks to the API directly. */
export async function apiRequest<S extends z.ZodType>(
  path: string,
  { method = 'GET', body, accessToken, schema }: ApiRequestOptions<S> = {},
): Promise<ApiResult<z.infer<S>>> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (accessToken) headers.authorization = `Bearer ${accessToken}`;

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
    });
  } catch {
    return { ok: false, status: 0, error: { code: 'errors.internal' } };
  }

  const json: unknown = response.status === 204 ? null : await response.json().catch(() => null);

  if (!response.ok) {
    const parsed = apiErrorSchema.safeParse(json);
    return {
      ok: false,
      status: response.status,
      error: parsed.success ? parsed.data.error : { code: 'errors.internal' },
    };
  }

  if (!schema) return { ok: true, data: json as z.infer<S> };
  const parsed = schema.safeParse(json);
  if (!parsed.success) return { ok: false, status: 502, error: { code: 'errors.internal' } };
  return { ok: true, data: parsed.data };
}
