import { adminSummaryResponseSchema, monthKeySchema } from '@bibleapp/shared';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { SummaryEditor } from '@/components/editor/SummaryEditor';
import styles from '@/components/panel/panel.module.css';
import { getLocale, getT } from '@/lib/i18n';
import { apiGet } from '@/lib/panel';
import { getCurrentUser } from '@/lib/session';

export default async function MonthSummaryPage({ params }: { params: Promise<{ month: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (user.role !== 'super_admin') notFound();
  const month = monthKeySchema.safeParse((await params).month);
  if (!month.success) notFound();

  const [summary, t, locale] = await Promise.all([
    apiGet(`/admin/monthly-books/${month.data}/summary`, adminSummaryResponseSchema),
    getT(),
    getLocale(),
  ]);
  if (!summary.ok) {
    return (
      <main className={`${styles.main} ${styles.centered}`}>
        <Link href="/dashboard/admin/monthly-book" className={styles.back}>
          {t('summaryEditor.back')}
        </Link>
        <p role="alert" className={styles.error}>
          {summary.status === 404 ? t('summaryEditor.needsPlan') : t(summary.error.code)}
        </p>
      </main>
    );
  }

  const monthLabel = new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${month.data}-01T00:00:00Z`));
  return <SummaryEditor initial={summary.data} monthLabel={monthLabel} uiLocale={locale} />;
}
