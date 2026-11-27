'use client';

import { BLOCK_PASSAGE_COUNT, type EditorBlock, LOCALES, type Locale } from '@bibleapp/shared';
import { useTranslation } from 'react-i18next';
import { BLOCK_FIELDS, readField, writeField } from './content';
import styles from './editor.module.css';

interface BlockEditorProps {
  block: EditorBlock;
  /** Position in the day, 1-based, as the validator reports it. */
  position: number;
  isFirst: boolean;
  isLast: boolean;
  hasIssue: boolean;
  onChange: (block: EditorBlock) => void;
  onMove: (offset: -1 | 1) => void;
  onRemove: () => void;
}

export function BlockEditor({
  block,
  position,
  isFirst,
  isLast,
  hasIssue,
  onChange,
  onMove,
  onRemove,
}: BlockEditorProps) {
  const { t } = useTranslation();
  const passageCount = BLOCK_PASSAGE_COUNT[block.type];
  const languageLabel = (locale: Locale) =>
    locale === 'es' ? t('editor.spanish') : t('editor.english');
  const passageLabel = (index: number) =>
    block.type === 'compare'
      ? t(index === 0 ? 'editor.otPassage' : 'editor.ntPassage')
      : t('blockTypes.passage');

  return (
    <article className={styles.block} data-issue={hasIssue || undefined}>
      <header className={styles.blockHeader}>
        <span className={styles.blockIndex}>{position}</span>
        <h4>{t(`blockTypes.${block.type}`)}</h4>
        <div className={styles.blockTools}>
          <button type="button" onClick={() => onMove(-1)} disabled={isFirst}>
            {t('common.moveUp')}
          </button>
          <button type="button" onClick={() => onMove(1)} disabled={isLast}>
            {t('common.moveDown')}
          </button>
          <button type="button" onClick={onRemove} className={styles.danger}>
            {t('common.remove')}
          </button>
        </div>
      </header>

      {passageCount > 0 ? (
        <div className={styles.passages}>
          {Array.from({ length: passageCount }, (_, index) => (
            <label key={index} className={styles.field}>
              <span>{passageLabel(index)}</span>
              <input
                value={block.passages[index] ?? ''}
                placeholder="MAT.6.25-MAT.6.34"
                spellCheck={false}
                onChange={(event) => {
                  const passages = Array.from(
                    { length: passageCount },
                    (_, i) => block.passages[i] ?? '',
                  );
                  passages[index] = event.target.value.toUpperCase();
                  onChange({ ...block, passages });
                }}
              />
            </label>
          ))}
          <p className={styles.hint}>{t('editor.passageHint')}</p>
        </div>
      ) : null}

      <div className={styles.languages}>
        {LOCALES.map((locale) => (
          <div key={locale} className={styles.languageColumn} lang={locale}>
            <p className={styles.languageLabel}>{languageLabel(locale)}</p>
            {BLOCK_FIELDS[block.type].map((field) => {
              const value = readField(block.content[locale], field);
              const update = (next: string) =>
                onChange({
                  ...block,
                  content: {
                    ...block.content,
                    [locale]: writeField(block.content[locale], field, next),
                  },
                });
              return (
                <label key={field.key} className={styles.field}>
                  <span>{t(`editor.fields.${field.key}`)}</span>
                  {field.kind === 'line' ? (
                    <input value={value} onChange={(event) => update(event.target.value)} />
                  ) : (
                    <textarea
                      value={value}
                      rows={field.kind === 'options' ? 4 : 3}
                      onChange={(event) => update(event.target.value)}
                    />
                  )}
                </label>
              );
            })}
          </div>
        ))}
      </div>
    </article>
  );
}
