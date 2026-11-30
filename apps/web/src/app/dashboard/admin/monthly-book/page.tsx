import { adminMonthlyBooksResponseSchema, BOOK_CODES } from '@bibleapp/shared';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Notice } from '@/components/panel/Notice';
import styles from '@/components/panel/panel.module.css';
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
              <label className={styles.field}>
                <span>{t('monthlyBook.month')}</span>
                <input
                  type="month"
                  name="month"
                  required
                  min={list.data.currentMonth}
                  defaultValue={list.data.currentMonth}
                  className={styles.input}
                />
              </label>
              <label className={styles.field}>
                <span>{t('monthlyBook.book')}</span>
                <select name="bookCode" required defaultValue="">
                  <option value="" disabled>
                    —
                  </option>
                  {BOOK_CODES.map((code) => (
                    <option key={code} value={code}>
                      {t(`books.${code}`)}
                    </option>
                  ))}
                </select>
              </label>
              <div className={styles.actions}>
                <button type="submit" className={styles.primary}>
                  {t('monthlyBook.choose')}
                </button>
              </div>
            </form>
          </section>

          {list.data.items.length === 0 ? (
            <p className={styles.muted}>{t('monthlyBook.none')}</p>
          ) : (
            <ul className={styles.list}>
              {list.data.items.map((book) => (
                <li key={book.month} className={styles.item}>
                  <h3>
                    {monthName.format(new Date(`${book.month}-01T00:00:00Z`))} ·{' '}
                    {t(`books.${book.bookCode}`)}
                  </h3>
                  <div className={styles.meta}>
                    <span>{t('monthlyBook.estimatedCalls', { count: book.estimatedCalls })}</span>
                  </div>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th scope="col">{t('monthlyBook.colSegment')}</th>
                        <th scope="col">{t('monthlyBook.colChapters')}</th>
                        <th scope="col">{t('monthlyBook.colDates')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {book.segments.map((segment) => (
                        <tr key={segment.segmentNumber}>
                          <td>{t('monthlyBook.segment', { number: segment.segmentNumber })}</td>
                          <td>
                            {t('monthlyBook.chapters', {
                              from: segment.fromChapter,
                              to: segment.toChapter,
                            })}{' '}
                            · {t('monthlyBook.verses', { count: segment.verseCount })}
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
                  <form action={removeMonthlyBookAction} className={styles.actions}>
                    <input type="hidden" name="month" value={book.month} />
                    <button type="submit" className={styles.danger}>
                      {t('common.remove')}
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </main>
  );
}
