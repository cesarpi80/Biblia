'use client';

import {
  type ApiError,
  BLOCK_PASSAGE_COUNT,
  BLOCK_TYPES,
  type BlockType,
  CHURCH_SERIES_PER_MONTH,
  type EditorSeriesResponse,
  type EditorTopic,
  LOCALES,
  type Locale,
  SERIES_RULES,
  type SeriesDocument,
  type SeriesIssue,
  TRACKS,
  validateSeries,
} from '@bibleapp/shared';
import Link from 'next/link';
import { useMemo, useState, useTransition } from 'react';
import { useTranslation } from 'react-i18next';
import {
  changeStatusAction,
  deleteSeriesAction,
  type EditorActionResult,
  saveSeriesAction,
} from '@/app/dashboard/series/actions';
import { BlockEditor } from './BlockEditor';
import { newBlock, normalizeDocument } from './content';
import styles from './editor.module.css';
import { PhonePreview } from './PhonePreview';

type Message = { kind: 'error'; error: ApiError['error'] } | { kind: 'ok'; text: string };

export function SeriesEditor({
  initial,
  topics,
  uiLocale,
}: {
  initial: EditorSeriesResponse;
  topics: EditorTopic[];
  uiLocale: Locale;
}) {
  const { t } = useTranslation();
  const [doc, setDoc] = useState<SeriesDocument>(initial.document);
  const [server, setServer] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const [dayIndex, setDayIndex] = useState(0);
  const [previewLocale, setPreviewLocale] = useState<Locale>(uiLocale);
  const [newBlockType, setNewBlockType] = useState<BlockType>('hook');
  const [message, setMessage] = useState<Message | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pending, startTransition] = useTransition();

  const published = server.status === 'published';
  const normalized = useMemo(() => normalizeDocument(doc), [doc]);
  const validation = useMemo(() => validateSeries(normalized), [normalized]);
  const errors = validation.issues.filter((issue) => issue.severity === 'error');
  const warnings = validation.issues.filter((issue) => issue.severity === 'warning');
  const day = doc.days[dayIndex];
  const dayIssues = validation.issues.filter((issue) => issue.day === dayIndex + 1);

  const update = (change: (draft: SeriesDocument) => void) => {
    setDoc((previous) => {
      const next = structuredClone(previous);
      change(next);
      return next;
    });
    setDirty(true);
    setMessage(null);
  };

  const apply = (result: EditorActionResult | undefined, okText: string) => {
    if (!result) return false;
    if (!result.ok) {
      setMessage({ kind: 'error', error: result.error });
      return false;
    }
    setServer(result.series);
    setDoc(result.series.document);
    setDirty(false);
    setMessage({ kind: 'ok', text: okText });
    return true;
  };

  const save = () =>
    startTransition(async () => {
      apply(await saveSeriesAction(server.id, normalized), t('common.saved'));
    });

  const setStatus = (action: 'publish' | 'unpublish') =>
    startTransition(async () => {
      if (action === 'publish' && dirty) {
        if (!apply(await saveSeriesAction(server.id, normalized), t('common.saved'))) return;
      }
      apply(
        await changeStatusAction(server.id, action),
        action === 'publish' ? t('editor.statusPublished') : t('editor.statusDraft'),
      );
    });

  const remove = () =>
    startTransition(async () => {
      apply(await deleteSeriesAction(server.id), '');
    });

  const issueText = (issue: SeriesIssue) => {
    const params = { ...issue.params };
    if (params.language === 'es' || params.language === 'en') {
      params.language = params.language === 'es' ? t('editor.spanish') : t('editor.english');
    }
    const where =
      issue.day && issue.block
        ? `${t('seriesIssues.whereBlock', { day: issue.day, block: issue.block })}: `
        : issue.day
          ? `${t('seriesIssues.where', { day: issue.day })}: `
          : '';
    return where + t(`seriesIssues.${issue.code}`, params);
  };

  const estimate = server.estimate;
  const number = new Intl.NumberFormat(uiLocale);
  const topicName = (topic: EditorTopic) => (uiLocale === 'es' ? topic.nameEs : topic.nameEn);

  return (
    <div className={styles.page}>
      <header className={styles.toolbar}>
        <Link href="/dashboard/series" className={styles.back}>
          {t('editor.title')}
        </Link>
        <span className={published ? styles.published : styles.draft}>
          {published ? t('editor.statusPublished') : t('editor.statusDraft')}
        </span>
        {dirty ? <span className={styles.unsaved}>{t('editor.unsaved')}</span> : null}
        <div className={styles.toolbarActions}>
          {published ? (
            <button type="button" onClick={() => setStatus('unpublish')} disabled={pending}>
              {t('editor.unpublish')}
            </button>
          ) : (
            <>
              <button type="button" onClick={save} disabled={pending || !dirty}>
                {pending ? t('common.saving') : t('editor.save')}
              </button>
              <button
                type="button"
                className={styles.primary}
                onClick={() => setStatus('publish')}
                disabled={pending || !validation.canPublish}
              >
                {t('editor.publish')}
              </button>
            </>
          )}
        </div>
      </header>

      <div role="status" aria-live="polite" className={styles.message}>
        {message?.kind === 'error' ? (
          <p className={styles.errorText}>
            {t(message.error.code, { limit: CHURCH_SERIES_PER_MONTH })}
          </p>
        ) : message?.kind === 'ok' && message.text ? (
          <p className={styles.okText}>{message.text}</p>
        ) : null}
      </div>

      <div className={styles.layout}>
        <fieldset className={styles.editor} disabled={published || pending}>
          {published ? <p className={styles.notice}>{t('editor.publishedReadOnly')}</p> : null}

          <section className={styles.section}>
            <div className={styles.row}>
              <label className={styles.field}>
                <span>{t('editor.topic')}</span>
                <select
                  value={doc.topicId}
                  onChange={(event) => update((draft) => void (draft.topicId = event.target.value))}
                >
                  {topics
                    .filter((topic) => !topic.isSensitive)
                    .map((topic) => (
                      <option key={topic.id} value={topic.id}>
                        {topicName(topic)}
                      </option>
                    ))}
                </select>
              </label>
              <label className={styles.field}>
                <span>{t('editor.track')}</span>
                <select
                  value={doc.track}
                  onChange={(event) =>
                    update((draft) => {
                      const track = TRACKS.find((item) => item === event.target.value);
                      if (track) draft.track = track;
                    })
                  }
                >
                  {TRACKS.map((track) => (
                    <option key={track} value={track}>
                      {t(`tracks.${track}`)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className={styles.languages}>
              {LOCALES.map((locale) => (
                <div key={locale} className={styles.languageColumn} lang={locale}>
                  <p className={styles.languageLabel}>
                    {locale === 'es' ? t('editor.spanish') : t('editor.english')}
                  </p>
                  <label className={styles.field}>
                    <span>{t('editor.seriesTitle')}</span>
                    <input
                      value={doc.title[locale]}
                      maxLength={120}
                      onChange={(event) =>
                        update((draft) => void (draft.title[locale] = event.target.value))
                      }
                    />
                  </label>
                  <label className={styles.field}>
                    <span>{t('editor.summary')}</span>
                    <textarea
                      rows={3}
                      value={doc.summary[locale]}
                      onChange={(event) =>
                        update((draft) => void (draft.summary[locale] = event.target.value))
                      }
                    />
                  </label>
                </div>
              ))}
            </div>
          </section>

          <nav className={styles.dayTabs} aria-label={t('editor.days')}>
            {doc.days.map((_, index) => {
              const hasError = errors.some((issue) => issue.day === index + 1);
              return (
                <button
                  key={index}
                  type="button"
                  aria-pressed={index === dayIndex}
                  data-issue={hasError || undefined}
                  onClick={() => setDayIndex(index)}
                >
                  {t('editor.day', { day: index + 1 })}
                </button>
              );
            })}
            {doc.days.length < SERIES_RULES.maxDays ? (
              <button
                type="button"
                onClick={() => {
                  update((draft) =>
                    draft.days.push({ title: { es: '', en: '' }, minutes: 10, blocks: [] }),
                  );
                  setDayIndex(doc.days.length);
                }}
              >
                + {t('editor.addDay')}
              </button>
            ) : null}
          </nav>

          {day ? (
            <section className={styles.section}>
              <div className={styles.row}>
                {LOCALES.map((locale) => (
                  <label key={locale} className={styles.field} lang={locale}>
                    <span>
                      {t('editor.dayTitle')} (
                      {locale === 'es' ? t('editor.spanish') : t('editor.english')})
                    </span>
                    <input
                      value={day.title[locale]}
                      onChange={(event) =>
                        update((draft) => {
                          const target = draft.days[dayIndex];
                          if (target) target.title[locale] = event.target.value;
                        })
                      }
                    />
                  </label>
                ))}
                <label className={`${styles.field} ${styles.narrow}`}>
                  <span>{t('editor.minutes')}</span>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={day.minutes}
                    onChange={(event) =>
                      update((draft) => {
                        const target = draft.days[dayIndex];
                        const minutes = Number.parseInt(event.target.value, 10);
                        if (target && Number.isFinite(minutes)) target.minutes = minutes;
                      })
                    }
                  />
                </label>
              </div>

              {day.blocks.map((block, blockIndex) => (
                <BlockEditor
                  key={`${dayIndex}-${blockIndex}`}
                  block={block}
                  position={blockIndex + 1}
                  isFirst={blockIndex === 0}
                  isLast={blockIndex === day.blocks.length - 1}
                  hasIssue={dayIssues.some(
                    (issue) => issue.block === blockIndex + 1 && issue.severity === 'error',
                  )}
                  onChange={(next) =>
                    update((draft) => {
                      const target = draft.days[dayIndex];
                      if (target) target.blocks[blockIndex] = next;
                    })
                  }
                  onMove={(offset) =>
                    update((draft) => {
                      const blocks = draft.days[dayIndex]?.blocks;
                      const moved = blocks?.splice(blockIndex, 1)[0];
                      if (blocks && moved) blocks.splice(blockIndex + offset, 0, moved);
                    })
                  }
                  onRemove={() =>
                    update((draft) => void draft.days[dayIndex]?.blocks.splice(blockIndex, 1))
                  }
                />
              ))}

              {day.blocks.length < SERIES_RULES.maxBlocksPerDay ? (
                <div className={styles.addBlock}>
                  <label className={styles.field}>
                    <span>{t('editor.blockType')}</span>
                    <select
                      value={newBlockType}
                      onChange={(event) => {
                        const type = BLOCK_TYPES.find((item) => item === event.target.value);
                        if (type) setNewBlockType(type);
                      }}
                    >
                      {BLOCK_TYPES.map((type) => (
                        <option key={type} value={type}>
                          {t(`blockTypes.${type}`)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      update((draft) =>
                        draft.days[dayIndex]?.blocks.push(
                          newBlock(newBlockType, BLOCK_PASSAGE_COUNT[newBlockType]),
                        ),
                      )
                    }
                  >
                    + {t('editor.addBlock')}
                  </button>
                </div>
              ) : null}

              {doc.days.length > 1 ? (
                <button
                  type="button"
                  className={styles.danger}
                  onClick={() => {
                    update((draft) => void draft.days.splice(dayIndex, 1));
                    setDayIndex(Math.max(0, dayIndex - 1));
                  }}
                >
                  {t('editor.removeDay')}
                </button>
              ) : null}
            </section>
          ) : null}

          {!published ? (
            <div className={styles.deleteRow}>
              {confirmDelete ? (
                <>
                  <span>{t('editor.confirmDelete')}</span>
                  <button type="button" className={styles.danger} onClick={remove}>
                    {t('common.delete')}
                  </button>
                  <button type="button" onClick={() => setConfirmDelete(false)}>
                    {t('common.cancel')}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className={styles.danger}
                  onClick={() => setConfirmDelete(true)}
                >
                  {t('editor.deleteDraft')}
                </button>
              )}
            </div>
          ) : null}
        </fieldset>

        <aside className={styles.side}>
          <section className={styles.panel} aria-labelledby="rules-title">
            <h3 id="rules-title">{t('editor.validator')}</h3>
            {validation.issues.length === 0 ? (
              <p className={styles.okText}>{t('editor.noIssues')}</p>
            ) : (
              <>
                <p className={styles.muted}>
                  {t('editor.errorsCount', { count: errors.length })} ·{' '}
                  {t('editor.warningsCount', { count: warnings.length })}
                </p>
                <ul className={styles.issues}>
                  {[...errors, ...warnings].map((issue, index) => (
                    <li key={index} data-severity={issue.severity}>
                      <button
                        type="button"
                        onClick={() => issue.day && setDayIndex(issue.day - 1)}
                        disabled={!issue.day}
                      >
                        {issueText(issue)}
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <p className={styles.muted}>
              {t('editor.completeLanguages', {
                languages:
                  validation.completeLanguages
                    .map((locale) => (locale === 'es' ? t('editor.spanish') : t('editor.english')))
                    .join(', ') || t('editor.none'),
              })}
            </p>
          </section>

          <section className={styles.panel} aria-labelledby="calls-title">
            <h3 id="calls-title">{t('editor.calls')}</h3>
            <p>{t('editor.newPassages', { count: estimate.newPassages })}</p>
            <p>{t('editor.callsNow', { count: estimate.callsNow })}</p>
            <p className={estimate.withinBudget ? undefined : styles.errorText}>
              {t('editor.worstCase', {
                calls: number.format(estimate.worstCaseMonthlyCallsAfter),
                limit: number.format(estimate.hardLimit),
              })}
            </p>
            {!estimate.withinBudget ? (
              <p className={styles.errorText}>{t('editor.overBudget')}</p>
            ) : null}
            {estimate.churchMonthlyLimit !== null ? (
              <p>
                {t('editor.churchQuota', {
                  used: estimate.churchPublishedThisMonth ?? 0,
                  limit: estimate.churchMonthlyLimit,
                })}
              </p>
            ) : null}
            {dirty ? <p className={styles.muted}>{t('editor.unsaved')}</p> : null}
          </section>

          <section className={styles.panel} aria-labelledby="preview-title">
            <div className={styles.previewHeader}>
              <h3 id="preview-title">{t('editor.preview')}</h3>
              <div
                className={styles.segmented}
                role="group"
                aria-label={t('editor.previewLanguage')}
              >
                {LOCALES.map((locale) => (
                  <button
                    key={locale}
                    type="button"
                    aria-pressed={previewLocale === locale}
                    onClick={() => setPreviewLocale(locale)}
                  >
                    {locale.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
            <PhonePreview
              key={`${dayIndex}-${previewLocale}`}
              day={day}
              dayNumber={dayIndex + 1}
              daysCount={doc.days.length}
              track={doc.track}
              locale={previewLocale}
            />
          </section>
        </aside>
      </div>
    </div>
  );
}
