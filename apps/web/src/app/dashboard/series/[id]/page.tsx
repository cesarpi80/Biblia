import { editorSeriesResponseSchema, editorTopicsResponseSchema } from '@bibleapp/shared';
import { notFound, redirect } from 'next/navigation';
import { SeriesEditor } from '@/components/editor/SeriesEditor';
import { apiRequest } from '@/lib/api';
import { getLocale, getT } from '@/lib/i18n';
import { getAccessToken, getCurrentUser } from '@/lib/session';

export default async function SeriesEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (user.role !== 'super_admin' && !(user.role === 'pastor' && user.churchId)) notFound();

  const { id } = await params;
  const accessToken = await getAccessToken();
  const auth = accessToken ? { accessToken } : {};
  const [series, topics, t, locale] = await Promise.all([
    apiRequest(`/editor/series/${encodeURIComponent(id)}`, {
      ...auth,
      schema: editorSeriesResponseSchema,
    }),
    apiRequest('/editor/topics', { ...auth, schema: editorTopicsResponseSchema }),
    getT(),
    getLocale(),
  ]);
  if (!series.ok && (series.status === 404 || series.status === 400)) notFound();
  if (!series.ok || !topics.ok) {
    const code = !series.ok
      ? series.error.code
      : !topics.ok
        ? topics.error.code
        : 'errors.internal';
    return (
      <main>
        <p role="alert">{t(code)}</p>
      </main>
    );
  }

  return <SeriesEditor initial={series.data} topics={topics.data.topics} uiLocale={locale} />;
}
