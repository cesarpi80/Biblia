import { reportsResponseSchema } from '@bibleapp/shared';
import { notFound } from 'next/navigation';
import { Notice } from '@/components/panel/Notice';
import styles from '@/components/panel/panel.module.css';
import { getLocale, getT } from '@/lib/i18n';
import { apiGet, readNotice } from '@/lib/panel';
import { getCurrentUser } from '@/lib/session';
import { resolveReportAction } from '../actions';

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; done?: string }>;
}) {
  if ((await getCurrentUser())?.role !== 'pastor') notFound();
  const [list, t, locale] = await Promise.all([
    apiGet('/church/reports', reportsResponseSchema),
    getT(),
    getLocale(),
  ]);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });

  const resolveButton = (
    id: string,
    status: 'resolved' | 'dismissed',
    removeContent: boolean,
    label: string,
  ) => (
    <form action={resolveReportAction}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <input type="hidden" name="removeContent" value={String(removeContent)} />
      <button type="submit" className={removeContent ? styles.danger : styles.secondary}>
        {label}
      </button>
    </form>
  );

  return (
    <>
      <h1>{t('panel.reports')}</h1>
      <Notice notice={readNotice(await searchParams)} t={t} />
      {!list.ok ? (
        <Notice notice={{ error: list.error.code, done: false }} t={t} />
      ) : list.data.reports.length === 0 ? (
        <p className={styles.muted}>{t('panel.noReports')}</p>
      ) : (
        <ul className={styles.list}>
          {list.data.reports.map((report) => (
            <li key={report.id} className={styles.item}>
              <div className={styles.meta}>
                <span className={styles.badge}>{t(`report.targets.${report.targetType}`)}</span>
                <span>{date.format(new Date(report.createdAt))}</span>
              </div>
              <p>
                <strong>{t('report.reason')}:</strong> {report.reason}
              </p>
              <p>
                <strong>{t('panel.reportedContent')}:</strong>{' '}
                {report.preview ?? t('panel.contentGone')}
              </p>
              <div className={styles.actions}>
                {report.preview !== null
                  ? resolveButton(report.id, 'resolved', true, t('panel.removeContent'))
                  : null}
                {resolveButton(report.id, 'resolved', false, t('panel.resolveKeep'))}
                {resolveButton(report.id, 'dismissed', false, t('panel.dismiss'))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
