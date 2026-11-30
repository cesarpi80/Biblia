'use client';

import {
  type AdminSummaryResponse,
  type ApiError,
  BLOCK_PASSAGE_COUNT,
  type BlockType,
  LOCALES,
  type Locale,
  SUMMARY_BLOCK_TYPES,
  SUMMARY_RULES,
  type SummaryDocument,
  type SummaryIssue,
  validateSummary,
} from '@bibleapp/shared';
import Link from 'next/link';
import { useMemo, useState, useTransition } from 'react';
import { useTranslation } from 'react-i18next';
import {
  saveSummaryAction,
  setSummaryStatusAction,
  type SummaryActionResult,
} from '@/app/dashboard/admin/monthly-book/actions';
import { BlockEditor } from './BlockEditor';
import { newBlock, normalizeBlock } from './content';
import styles from './editor.module.css';
import { PhonePreview } from './PhonePreview';

type Message = { kind: 'error'; error: ApiError['error'] } | { kind: 'ok'; text: string };

/** End-of-month summary: study blocks without private answers, checked as it is written. */
export function SummaryEditor({
  initial,
  monthLabel,
  uiLocale,
}: {
  initial: AdminSummaryResponse;
  monthLabel: string;
  uiLocale: Locale;
}) {
  const { t } = useTranslation();
  const [doc, setDoc] = useState<SummaryDocument>(initial.document);
  const [server, setServer] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const [previewLocale, setPreviewLocale] = useState<Locale>(uiLocale);
  const [newBlockType, setNewBlockType] = useState<BlockType>('insight');
  const [message, setMessage] = useState<Message | null>(null);
  const [pending, startTransition] = useTransition();

  const published = server.status === 'published';
  const normalized = useMemo(() => ({ blocks: doc.blocks.map(normalizeBlock) }), [doc]);
  const validation = useMemo(
    () => validateSummary(normalized, server.books),
    [normalized, server.books],
  );
  const errors = validation.issues.filter((issue) => issue.severity === 'error');
  const warnings = validation.issues.filter((issue) => issue.severity === 'warning');
  const languageName = (locale: Locale) =>
    locale === 'es' ? t('editor.spanish') : t('editor.english');

  const update = (change: (draft: SummaryDocument) => void) => {
    setDoc((previous) => {
      const next = structuredClone(previous);
      change(next);
      return next;
    });
    setDirty(true);
    setMessage(null);
  };

  const apply = (result: SummaryActionResult, okText: string) => {
    if (!result.ok) {
      setMessage({ kind: 'error', error: result.error });
      return false;
    }
    setServer(result.summary);
    setDoc(result.summary.document);
    setDirty(false);
    setMessage({ kind: 'ok', text: okText });
    return true;
  };

  const save = () =>
    startTransition(async () => {
      apply(await saveSummaryAction(server.month, normalized), t('common.saved'));
    });

  const setStatus = (action: 'publish' | 'unpublish') =>
    startTransition(async () => {
      if (action === 'publish' && (dirty || !server.exists)) {
        if (!apply(await saveSummaryAction(server.month, normalized), t('common.saved'))) return;
      }
      apply(
        await setSummaryStatusAction(server.month, action),
        action === 'publish' ? t('editor.statusPublished') : t('editor.statusDraft'),
      );
    });

  const issueText = (issue: SummaryIssue) => {
    const params = { ...issue.params };
    if (params.language === 'es' || params.language === 'en') {
      params.language = languageName(params.language);
    }
    const where = issue.block ? `${t('summaryIssues.whereBlock', { block: issue.block })}: ` : '';
    return where + t(`summaryIssues.${issue.code}`, params);
  };

  return (
    <div className={styles.page}>
      <header className={styles.toolbar}>
        <Link href="/dashboard/admin/monthly-book" className={styles.back}>
          {t('summaryEditor.back')}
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
          <p className={styles.errorText}>{t(message.error.code)}</p>
        ) : message?.kind === 'ok' && message.text ? (
          <p className={styles.okText}>{message.text}</p>
        ) : null}
      </div>

      <div className={styles.layout}>
        <fieldset className={styles.editor} disabled={published || pending}>
          {published ? <p className={styles.notice}>{t('editor.publishedReadOnly')}</p> : null}
          <section className={styles.section}>
            <h1>{t('summaryEditor.title', { month: monthLabel })}</h1>
            <p className={styles.muted}>{t('summaryEditor.intro')}</p>
            <p className={styles.muted}>
              {server.books.map((code) => t(`books.${code}`)).join(', ')}
            </p>

            {doc.blocks.map((block, index) => (
              <BlockEditor
                key={index}
                block={block}
                position={index + 1}
                isFirst={index === 0}
                isLast={index === doc.blocks.length - 1}
                hasIssue={errors.some((issue) => issue.block === index + 1)}
                onChange={(next) => update((draft) => void (draft.blocks[index] = next))}
                onMove={(offset) =>
                  update((draft) => {
                    const moved = draft.blocks.splice(index, 1)[0];
                    if (moved) draft.blocks.splice(index + offset, 0, moved);
                  })
                }
                onRemove={() => update((draft) => void draft.blocks.splice(index, 1))}
              />
            ))}

            {doc.blocks.length < SUMMARY_RULES.maxBlocks ? (
              <div className={styles.addBlock}>
                <label className={styles.field}>
                  <span>{t('editor.blockType')}</span>
                  <select
                    value={newBlockType}
                    onChange={(event) => {
                      const type = SUMMARY_BLOCK_TYPES.find((item) => item === event.target.value);
                      if (type) setNewBlockType(type);
                    }}
                  >
                    {SUMMARY_BLOCK_TYPES.map((type) => (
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
                      draft.blocks.push(newBlock(newBlockType, BLOCK_PASSAGE_COUNT[newBlockType])),
                    )
                  }
                >
                  + {t('editor.addBlock')}
                </button>
              </div>
            ) : null}
          </section>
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
                      {issueText(issue)}
                    </li>
                  ))}
                </ul>
              </>
            )}
            {LOCALES.map((locale) => (
              <p key={locale} className={styles.muted}>
                {t('summaryEditor.minutes', {
                  minutes: validation.minutes[locale],
                  language: languageName(locale),
                })}
              </p>
            ))}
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
              key={previewLocale}
              day={{
                title: {
                  es: t('monthlyBook.summaryTitle', { lng: 'es' }),
                  en: t('monthlyBook.summaryTitle', { lng: 'en' }),
                },
                minutes: Math.max(1, validation.minutes[previewLocale]),
                blocks: normalized.blocks,
              }}
              dayNumber={1}
              daysCount={1}
              track="growing"
              locale={previewLocale}
              kicker={monthLabel}
              showComplete={false}
            />
          </section>
        </aside>
      </div>
    </div>
  );
}
