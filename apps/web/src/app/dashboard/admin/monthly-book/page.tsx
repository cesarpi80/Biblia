import { adminMonthlyBooksResponseSchema } from '@bibleapp/shared';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { BookPlanForm } from '@/components/panel/BookPlanForm';
import { Notice } from '@/components/panel/Notice';
import styles from '@/components/panel/panel.module.css';
import { formatDuration } from '@/lib/duration';
import { getLocale, getT } from '@/lib/i18n';
import { apiGet, readNotice } from '@/lib/panel';
import { getCurrentUser } from '@/lib/session';
import { removeMonthlyBookAction, setMonthlyBookAction } from './actions';

const DAY_MS = 86_400_000;

export default async function MonthlyBookPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; done?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (user.role !== 'super_admin') notFound();
  const [list, t, locale, params] = await Promise.all([
    apiGet('/admin/monthly-books', adminMonthlyBooksResponseSchema),
    getT(),
    getLocale(),
    searchParams,
  ]);
  // Plan dates are calendar days (UTC); format them without shifting to the server's zone.
  const day = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  const monthName = new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const number = new Intl.NumberFormat(locale);
  const formatDay = (iso: string, offsetDays = 0) =>
    day.format(new Date(Date.parse(`${iso}T00:00:00Z`) + offsetDays * DAY_MS));
  const bookName = (code: string) => t(`books.${code}`);

  return (
    <main className={`${styles.main} ${styles.centered}`}>
      <Link href="/dashboard" className={styles.back}>
        {t('web.backToDashboard')}
      </Link>
      <h1>{t('monthlyBook.title')}</h1>
      <p className={styles.muted}>{t('monthlyBook.adminIntro')}</p>
      <Notice notice={readNotice(params)} t={t} />
      {!list.ok ? (
        <Notice notice={{ error: list.error.code, done: false }} t={t} />
      ) : (
        <>
          <section className={styles.card} aria-labelledby="choose-book">
            <h2 id="choose-book">{t('monthlyBook.choose')}</h2>
            <p className={styles.hint}>
              {t('monthlyBook.budgetHint', {
                series: number.format(list.data.seriesWorstCase),
                limit: number.format(list.data.hardLimit),
              })}
            </p>
            <form action={setMonthlyBookAction} className={styles.form}>
              <BookPlanForm currentMonth={list.data.currentMonth} />
            </form>
          </section>

          {list.data.items.length === 0 ? (
            <p className={styles.muted}>{t('monthlyBook.none')}</p>
          ) : (
            <ul className={styles.list}>
              {list.data.items.map((plan) => {
                const readingDays = plan.days.filter((item) => item.chapters.length > 0);
                return (
                  <li key={plan.month} className={styles.item}>
                    <h3>
                      {monthName.format(new Date(`${plan.month}-01T00:00:00Z`))} ·{' '}
                      {plan.books.map(bookName).join(', ')}
                    </h3>
                    <div className={styles.meta}>
                      <span>{t('monthlyBook.readingDays', { count: readingDays.length })}</span>
                      <span>{t('monthlyBook.perDay', { minutes: plan.averageDailyMinutes })}</span>
                      <span>
                        {t('monthlyBook.total', { time: formatDuration(plan.totalMinutes, t) })}
                      </span>
                      <span>{t('monthlyBook.estimatedCalls', { count: plan.estimatedCalls })}</span>
                      <span className={styles.badge}>
                        {t(`monthlyBook.summaryStatus_${plan.summaryStatus}`)}
                      </span>
                    </div>
                    {plan.bookTotals.length > 1 ? (
                      <p className={styles.hint}>
                        {plan.bookTotals
                          .map(
                            (total) =>
                              `${bookName(total.bookCode)}: ${formatDuration(total.minutes, t)}`,
                          )
                          .join(' · ')}
                      </p>
                    ) : null}

                    <table className={styles.table}>
                      <thead>
                        <tr>
                          <th scope="col">{t('monthlyBook.colSegment')}</th>
                          <th scope="col">{t('monthlyBook.colDates')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {plan.segments.map((segment) => (
                          <tr key={segment.segmentNumber}>
                            <td>
                              {t('monthlyBook.segment', { number: segment.segmentNumber })} ·{' '}
                              {t('monthlyBook.verses', { count: segment.verseCount })}
                            </td>
                            <td>
                              {t('monthlyBook.dates', {
                                from: formatDay(segment.activeFrom),
                                to: formatDay(segment.activeTo, -1),
                              })}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    <details className={styles.details}>
                      <summary>{t('monthlyBook.showDays')}</summary>
                      <table className={styles.table}>
                        <thead>
                          <tr>
                            <th scope="col">{t('monthlyBook.colDay')}</th>
                            <th scope="col">{t('monthlyBook.colReading')}</th>
                            <th scope="col">{t('monthlyBook.colMinutes')}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {plan.days.map((item) => (
                            <tr key={item.dayNumber}>
                              <td>{formatDay(item.date)}</td>
                              <td>
                                {item.chapters.length === 0
                                  ? t('monthlyBook.catchUp')
                                  : item.chapters
                                      .map((chapter) =>
                                        t('monthlyBook.reference', {
                                          book: bookName(chapter.bookCode),
                                          chapter: chapter.chapter,
                                        }),
                                      )
                                      .join(', ')}
                              </td>
                              <td>{item.minutes > 0 ? item.minutes : '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </details>

                    <div className={styles.actions}>
                      <Link
                        href={`/dashboard/admin/monthly-book/${plan.month}/summary`}
                        className={styles.secondary}
                      >
                        {t('monthlyBook.editSummary')}
                      </Link>
                      <form action={removeMonthlyBookAction}>
                        <input type="hidden" name="month" value={plan.month} />
                        <button type="submit" className={styles.danger}>
                          {t('common.remove')}
                        </button>
                      </form>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </main>
  );
}
