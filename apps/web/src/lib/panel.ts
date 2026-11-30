import 'server-only';
import type { z } from 'zod';
import { apiRequest, type ApiResult } from './api';
import { getAccessToken } from './session';

export async function authOption(): Promise<{ accessToken?: string }> {
  const accessToken = await getAccessToken();
  return accessToken ? { accessToken } : {};
}

/** GET from the API with the signed-in user's token. */
export async function apiGet<S extends z.ZodType>(
  path: string,
  schema: S,
): Promise<ApiResult<z.infer<S>>> {
  return apiRequest(path, { schema, ...(await authOption()) });
}

export interface PageNotice {
  /** i18n key of an error to show. */
  error: string | null;
  done: boolean;
}

/** Only translation keys are accepted, so a crafted link cannot inject text. */
const NOTICE_KEY = /^(errors|validation)\.[A-Za-z]+$/;

export function readNotice(params: { error?: string; done?: string }): PageNotice {
  return {
    error: params.error && NOTICE_KEY.test(params.error) ? params.error : null,
    done: params.done === '1',
  };
}
