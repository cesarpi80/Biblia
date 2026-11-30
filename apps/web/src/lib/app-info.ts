import 'server-only';
import { type AppInfo, appInfoResponseSchema } from '@bibleapp/shared';
import { apiRequest } from './api';

/** Legal pages and the feedback address; null when the API cannot be reached. */
export async function getAppInfo(): Promise<AppInfo | null> {
  const result = await apiRequest('/app-info', { schema: appInfoResponseSchema });
  return result.ok ? result.data : null;
}
