import {
  apiErrorSchema,
  CHURCH_SERIES_PER_MONTH,
  editorSeriesListResponseSchema,
  editorTopicsResponseSchema,
  TRACKS,
} from '@bibleapp/shared';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { apiRequest } from '@/lib/api';
import { getLocale, getT } from '@/lib/i18n';
import { getAccessToken, getCurrentUser } from '@/lib/session';
import { createSeriesAction } from './actions';
import styles from './series.module.css';

const errorCodeSchema = apiErrorSchema.shape.error.shape.code;

export default async function SeriesListPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (user.role !== 'super_admin' && !(user.role === 'pastor' && user.churchId)) notFound();

  const accessToken = await getAccessToken();
  const auth = accessToken ? { accessToken } : {};
  const [series, topics, t, locale] = await Promise.all([
    apiRequest('/editor/series', { ...auth, schema: editorSeriesListResponseSchema }),
    apiRequest('/editor/topics', { ...auth, schema: editorTopicsResponseSchema }),
    getT(),
    getLocale(),
  ]);
  const actionError = errorCodeSchema.safeParse((await searchParams).error);
  const loadError = !series.ok ? series.error.code : !topics.ok ? topics.error.code : null;
  if (loadError || !series.ok || !topics.ok) {
    return (
      <main className={styles.main}>
        <p role="alert">{t(loadError ?? 'errors.internal')}</p>
      </main>
    );
  }

  const topicName = new Map(
    topics.data.topics.map((topic) => [topic.id, locale === 'es' ? topic.nameEs : topic.nameEn]),
  );
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  const studyTopics = topics.data.topics.filter((topic) => !topic.isSensitive);

  return (
    <main className={styles.main}>
      <Link href="/dashboard" className={styles.back}>
        {t('web.backToDashboard')}
      </Link>
      <h1>{t('editor.title')}</h1>
      <p className={styles.muted}>
        {user.role === 'super_admin' ? t('editor.scopeGlobal') : t('editor.scopeChurch')}
      </p>

      <section className={styles.card} aria-labelledby="new-series">
        <h2 id="new-series">{t('editor.newSeries')}</h2>
        {actionError.success ? (
          <p role="alert" className={styles.error}>
            {t(actionError.data, { limit: CHURCH_SERIES_PER_MONTH })}
          </p>
        ) : null}
        <form action={createSeriesAction} className={styles.newForm}>
          <label>
            <span>{t('editor.topic')}</span>
            <select name="topicId" required>
              {studyTopics.map((topic) => (
                <option key={topic.id} value={topic.id}>
                  {topicName.get(topic.id)}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>{t('editor.track')}</span>
            <select name="track" required>
              {TRACKS.map((track) => (
                <option key={track} value={track}>
                  {t(`tracks.${track}`)}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className={styles.primary}>
            {t('editor.create')}
          </button>
        </form>
      </section>

      {series.data.series.length === 0 ? (
        <p className={styles.muted}>{t('editor.empty')}</p>
      ) : (
        <table className={styles.table}>
          <thead>
            <tr>
              <th>{t('editor.seriesTitle')}</th>
              <th>{t('editor.topic')}</th>
              <th>{t('editor.track')}</th>
              <th>{t('editor.days')}</th>
              <th>{t('editor.updated')}</th>
            </tr>
          </thead>
          <tbody>
            {series.data.series.map((item) => (
              <tr key={item.id}>
                <td>
                  <Link href={`/dashboard/series/${item.id}`}>
                    {item.title[locale] || item.title.es || item.title.en || t('editor.newSeries')}
                  </Link>
                  <span className={item.status === 'published' ? styles.published : styles.draft}>
                    {item.status === 'published'
                      ? t('editor.statusPublished')
                      : t('editor.statusDraft')}
                  </span>
                </td>
                <td>{topicName.get(item.topicId)}</td>
                <td>
                  <span className={styles[item.track]}>{t(`tracks.${item.track}`)}</span>
                </td>
                <td>{item.daysCount}</td>
                <td>{date.format(new Date(item.updatedAt))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
