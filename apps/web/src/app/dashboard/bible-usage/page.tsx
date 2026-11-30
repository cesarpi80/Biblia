import { bibleUsageResponseSchema } from '@bibleapp/shared';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { apiRequest } from '@/lib/api';
import { getLocale, getT } from '@/lib/i18n';
import { getCurrentUser } from '@/lib/session';
import { ACCESS_COOKIE } from '@/lib/session-cookies';
import styles from './bible-usage.module.css';

export default async function BibleUsagePage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (user.role !== 'super_admin') notFound();

  const accessToken = (await cookies()).get(ACCESS_COOKIE)?.value;
  const result = await apiRequest('/admin/bible/usage', {
    ...(accessToken ? { accessToken } : {}),
    schema: bibleUsageResponseSchema,
  });
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  if (!result.ok) {
    return (
      <main className={styles.main}>
        <p role="alert">{t(result.error.code)}</p>
      </main>
    );
  }

  const usage = result.data;
  const number = new Intl.NumberFormat(locale);
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const overHardLimit = usage.projectedMonthTotal > usage.hardLimit;

  return (
    <main className={styles.main}>
      <Link href="/dashboard" className={styles.back}>
        {t('web.backToDashboard')}
      </Link>
      <h1>{t('bibleUsage.title')}</h1>
      <p className={styles.muted}>{t('bibleUsage.month', { month: usage.month })}</p>

      <section className={styles.stats}>
        <article className={styles.stat}>
          <h2>{t('bibleUsage.used')}</h2>
          <p className={styles.value}>{number.format(usage.used)}</p>
          <p className={styles.muted}>
            {t('bibleUsage.ofLimit', { limit: number.format(usage.hardLimit) })}
          </p>
          <p className={styles.muted}>
            {t('bibleUsage.planLimit', { limit: number.format(usage.planLimit) })}
          </p>
        </article>
        <article className={styles.stat}>
          <h2>{t('bibleUsage.projected')}</h2>
          <p className={overHardLimit ? styles.valueDanger : styles.value}>
            {number.format(usage.projectedMonthTotal)}
          </p>
        </article>
        <article className={styles.stat}>
          <h2>{t('bibleUsage.worstCase')}</h2>
          <p className={styles.value}>{number.format(usage.worstCaseMonthlyCalls)}</p>
          <p className={styles.muted}>
            {t('bibleUsage.worstCaseHint', { pairs: number.format(usage.requiredPairs) })}
          </p>
        </article>
        <article className={styles.stat}>
          <h2>{t('bibleUsage.monthlyBook')}</h2>
          <p className={styles.value}>{number.format(usage.monthlyBookWorstCase)}</p>
        </article>
        <article className={styles.stat}>
          <h2>{t('bibleUsage.capacity')}</h2>
          <p className={styles.value}>{number.format(usage.additionalSeriesCapacity)}</p>
          <p className={styles.muted}>{t('bibleUsage.capacityHint')}</p>
        </article>
      </section>

      <section className={styles.card}>
        <h2>{t('bibleUsage.versions')}</h2>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>{t('bibleUsage.version')}</th>
                <th>{t('bibleUsage.status')}</th>
                <th>{t('bibleUsage.cachedPassages')}</th>
                <th>{t('bibleUsage.maxBlock')}</th>
                <th>{t('bibleUsage.copyright')}</th>
              </tr>
            </thead>
            <tbody>
              {usage.versions.map((version) => (
                <tr key={version.code}>
                  <td>{version.code}</td>
                  <td>
                    {version.configured
                      ? t('bibleUsage.configured')
                      : t('bibleUsage.notConfigured')}
                  </td>
                  <td>{number.format(version.cachedPassages)}</td>
                  <td>{number.format(version.maxConsecutiveBlock)} / 500</td>
                  <td>{version.copyrightText ?? t('bibleUsage.noCopyright')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={styles.muted}>
          {t('bibleUsage.stale')}: {number.format(usage.stalePassages)}
        </p>
      </section>

      <section className={styles.card}>
        <h2>{t('bibleUsage.fums')}</h2>
        <dl className={styles.inline}>
          <dt>{t('bibleUsage.fumsPending')}</dt>
          <dd>{number.format(usage.fums.pending)}</dd>
          <dt>{t('bibleUsage.fumsFailed')}</dt>
          <dd>{number.format(usage.fums.failed)}</dd>
          <dt>{t('bibleUsage.fumsSent24h')}</dt>
          <dd>{number.format(usage.fums.sentLast24h)}</dd>
        </dl>
      </section>

      <section className={styles.card}>
        <h2>{t('bibleUsage.runs')}</h2>
        {usage.recentRuns.length === 0 ? (
          <p className={styles.muted}>{t('bibleUsage.noRuns')}</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{t('bibleUsage.started')}</th>
                  <th>{t('bibleUsage.kind')}</th>
                  <th>{t('bibleUsage.status')}</th>
                  <th>{t('bibleUsage.planned')}</th>
                  <th>{t('bibleUsage.made')}</th>
                </tr>
              </thead>
              <tbody>
                {usage.recentRuns.map((run) => (
                  <tr key={run.id}>
                    <td>{dateTime.format(new Date(run.startedAt))}</td>
                    <td>{t(`bibleUsage.kinds.${run.kind}`)}</td>
                    <td>{t(`bibleUsage.statuses.${run.status}`)}</td>
                    <td>{number.format(run.plannedCalls)}</td>
                    <td>{number.format(run.madeCalls)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
