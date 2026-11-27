import { type ApiErrorCode, apiErrorSchema } from '@bibleapp/shared';
import type { z } from 'zod';

// Expo inlines EXPO_PUBLIC_* variables at build time; keep the direct access.
const configuredApiUrl: unknown = process.env.EXPO_PUBLIC_API_URL;
export const API_URL =
  typeof configuredApiUrl === 'string' && configuredApiUrl
    ? configuredApiUrl
    : 'http://localhost:4000';

export interface ClientError {
  /** i18n key. */
  code: ApiErrorCode | 'errors.network';
  fields?: Record<string, string> | undefined;
}

export type ClientResult<T> =
  { ok: true; data: T } | { ok: false; status: number; error: ClientError };

export interface RequestOptions<S extends z.ZodType> {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  accessToken?: string | null;
  /** Schema of a successful response body; omit for empty responses. */
  schema?: S;
}

export async function request<S extends z.ZodType>(
  path: string,
  { method = 'GET', body, accessToken, schema }: RequestOptions<S> = {},
): Promise<ClientResult<z.infer<S>>> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (accessToken) headers.authorization = `Bearer ${accessToken}`;

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    return { ok: false, status: 0, error: { code: 'errors.network' } };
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

/** Maps zod issues to `{ field: i18nKey }`, matching the API's validation errors. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join('.') || '_';
    fields[key] ??= issue.message;
  }
  return fields;
}
