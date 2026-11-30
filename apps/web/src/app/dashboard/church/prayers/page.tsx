import { prayersResponseSchema } from '@bibleapp/shared';
import Link from 'next/link';
import { Notice } from '@/components/panel/Notice';
import styles from '@/components/panel/panel.module.css';
import { getLocale, getT } from '@/lib/i18n';
import { apiGet, readNotice } from '@/lib/panel';
import { getCurrentUser } from '@/lib/session';
import { setPrayerStatusAction } from '../actions';

export default async function PrayersPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; done?: string; scope?: string }>;
}) {
  const params = await searchParams;
  const user = await getCurrentUser();
  const isPastor = user?.role === 'pastor';
  const scope = isPastor && params.scope === 'private' ? 'private' : 'church';
  const back = `/dashboard/church/prayers${scope === 'private' ? '?scope=private' : ''}`;
  const [list, t, locale] = await Promise.all([
    apiGet(`/church/prayers?scope=${scope}&includeHidden=true`, prayersResponseSchema),
    getT(),
    getLocale(),
  ]);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });

  const statusButton = (id: string, status: 'open' | 'answered' | 'hidden', label: string) => (
    <form action={setPrayerStatusAction}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <input type="hidden" name="back" value={back} />
      <button type="submit" className={status === 'hidden' ? styles.danger : styles.secondary}>
        {label}
      </button>
    </form>
  );

  return (
    <>
      <h1>{t('panel.prayers')}</h1>
      <Notice notice={readNotice(params)} t={t} />
      {isPastor ? (
        <nav className={styles.tabs}>
          <Link
            href="/dashboard/church/prayers"
            aria-current={scope === 'church' ? 'page' : undefined}
          >
            {t('panel.prayersShared')}
          </Link>
          <Link
            href="/dashboard/church/prayers?scope=private"
            aria-current={scope === 'private' ? 'page' : undefined}
          >
            {t('panel.prayersPrivate')}
          </Link>
        </nav>
      ) : null}
      {!list.ok ? (
        <Notice notice={{ error: list.error.code, done: false }} t={t} />
      ) : list.data.prayers.length === 0 ? (
        <p className={styles.muted}>{t('panel.noPrayers')}</p>
      ) : (
        <ul className={styles.list}>
          {list.data.prayers.map((prayer) => (
            <li key={prayer.id} className={styles.item}>
              <div className={styles.meta}>
                <span>{prayer.authorName ?? t('prayer.anonymous')}</span>
                <span>{date.format(new Date(prayer.createdAt))}</span>
                <span className={styles.badge}>{t(`prayer.statuses.${prayer.status}`)}</span>
                <span>{t('prayer.prayingCount', { count: prayer.prayingCount })}</span>
              </div>
              <p>{prayer.body}</p>
              <div className={styles.actions}>
                {prayer.status !== 'answered'
                  ? statusButton(prayer.id, 'answered', t('prayer.markAnswered'))
                  : null}
                {prayer.status !== 'open'
                  ? statusButton(prayer.id, 'open', t('prayer.reopen'))
                  : null}
                {prayer.status !== 'hidden'
                  ? statusButton(prayer.id, 'hidden', t('prayer.hide'))
                  : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
