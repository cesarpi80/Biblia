'use client';

import {
  BOOK_CODES,
  type BookCode,
  estimatedMinutes,
  MAX_BOOKS_PER_MONTH,
  monthPlanIssue,
  planMonth,
} from '@bibleapp/shared';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDuration } from '@/lib/duration';
import styles from './panel.module.css';

/**
 * Month and ordered books for the reading plan, with a live estimate of the
 * daily load. The server plans again on save, with real word counts when known.
 */
export function BookPlanForm({ currentMonth }: { currentMonth: string }) {
  const { t } = useTranslation();
  const [month, setMonth] = useState(currentMonth);
  const [books, setBooks] = useState<BookCode[]>([]);
  const [next, setNext] = useState<BookCode | ''>('');

  const preview = useMemo(() => {
    if (books.length === 0 || !/^\d{4}-\d{2}$/.test(month)) return null;
    const issue = monthPlanIssue(books, month);
    if (issue) return { issue };
    const plan = planMonth(books, month);
    const readingDays = plan.days.filter((day) => day.chapters.length > 0);
    const total = estimatedMinutes(plan.days.reduce((sum, day) => sum + day.verseCount, 0));
    return {
      issue: null,
      readingDays: readingDays.length,
      total,
      perDay: total / Math.max(readingDays.length, 1),
      segments: plan.segments.length,
    };
  }, [books, month]);

  const move = (index: number, offset: -1 | 1) =>
    setBooks((list) => {
      const copy = [...list];
      const [item] = copy.splice(index, 1);
      if (item) copy.splice(index + offset, 0, item);
      return copy;
    });

  return (
    <>
      <label className={styles.field}>
        <span>{t('monthlyBook.month')}</span>
        <input
          type="month"
          name="month"
          required
          min={currentMonth}
          value={month}
          onChange={(event) => setMonth(event.target.value)}
          className={styles.input}
        />
      </label>

      <fieldset className={styles.field}>
        <legend>{t('monthlyBook.books')}</legend>
        {books.length > 0 ? (
          <ol className={styles.list}>
            {books.map((code, index) => (
              <li key={code} className={styles.meta}>
                <input type="hidden" name="books" value={code} />
                <span>{t(`books.${code}`)}</span>
                <button type="button" onClick={() => move(index, -1)} disabled={index === 0}>
                  {t('common.moveUp')}
                </button>
                <button
                  type="button"
                  onClick={() => move(index, 1)}
                  disabled={index === books.length - 1}
                >
                  {t('common.moveDown')}
                </button>
                <button
                  type="button"
                  className={styles.danger}
                  onClick={() => setBooks((list) => list.filter((item) => item !== code))}
                >
                  {t('common.remove')}
                </button>
              </li>
            ))}
          </ol>
        ) : null}
        {books.length < MAX_BOOKS_PER_MONTH ? (
          <div className={styles.meta}>
            <select
              aria-label={t('monthlyBook.book')}
              value={next}
              onChange={(event) => {
                const code = BOOK_CODES.find((item) => item === event.target.value);
                setNext(code ?? '');
              }}
            >
              <option value="">—</option>
              {BOOK_CODES.filter((code) => !books.includes(code)).map((code) => (
                <option key={code} value={code}>
                  {t(`books.${code}`)}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={next === ''}
              onClick={() => {
                if (next !== '') setBooks((list) => [...list, next]);
                setNext('');
              }}
            >
              + {t('monthlyBook.addBook')}
            </button>
          </div>
        ) : null}
      </fieldset>

      {preview ? (
        <div role="status" aria-live="polite" className={styles.hint}>
          {preview.issue ? (
            <p className={styles.error}>{t(`errors.monthlyPlan_${preview.issue}`)}</p>
          ) : (
            <p>
              <strong>{t('monthlyBook.preview')}:</strong>{' '}
              {t('monthlyBook.readingDays', { count: preview.readingDays })} ·{' '}
              {t('monthlyBook.perDay', { minutes: Math.round(preview.perDay) })} ·{' '}
              {t('monthlyBook.total', { time: formatDuration(preview.total, t) })} ·{' '}
              {t('monthlyBook.segmentsCount', { count: preview.segments })}
            </p>
          )}
        </div>
      ) : null}

      <div className={styles.actions}>
        <button
          type="submit"
          className={styles.primary}
          disabled={books.length === 0 || Boolean(preview?.issue)}
        >
          {t('monthlyBook.choose')}
        </button>
      </div>
    </>
  );
}
