'use client';

import type { EditorDay, Locale, Track } from '@bibleapp/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { contentFor } from './content';
import styles from './editor.module.css';

const str = (value: unknown): string => (typeof value === 'string' ? value : '');

function PassageCard({ reference }: { reference: string }) {
  const { t } = useTranslation();
  return (
    <div className={styles.previewPassage}>
      <p className={styles.previewReference}>{reference || '—'}</p>
      <p className={styles.previewScripture}>{t('editor.previewPassage')}</p>
    </div>
  );
}

/** Phone-sized preview of one day. Verses are never shown here: only references. */
export function PhonePreview({
  day,
  dayNumber,
  daysCount,
  track,
  locale,
  kicker,
  showComplete = true,
}: {
  day: EditorDay | undefined;
  dayNumber: number;
  daysCount: number;
  track: Track;
  locale: Locale;
  /** Replaces "Day N of M", e.g. for the month summary. */
  kicker?: string;
  showComplete?: boolean;
}) {
  const { t } = useTranslation();
  const [revealed, setRevealed] = useState<Set<number>>(new Set());
  if (!day) return null;
  const tt = (key: string, options?: Record<string, unknown>) =>
    t(key, { lng: locale, ...options });

  return (
    <div className={styles.phone} data-track={track}>
      <div className={styles.phoneScreen}>
        <p className={styles.previewProgress}>
          {kicker ?? tt('studies.dayOf', { day: dayNumber, total: daysCount })}
        </p>
        <h3 className={styles.previewTitle}>{day.title[locale] || '—'}</h3>
        <p className={styles.previewMuted}>{tt('common.minutes', { count: day.minutes })}</p>

        {day.blocks.map((block, index) => {
          const content = contentFor(block, locale);
          const key = `${index}-${block.type}`;
          switch (block.type) {
            case 'hook':
              return (
                <p key={key} className={styles.previewHook}>
                  {str(content.text)}
                </p>
              );
            case 'passage':
              return (
                <div key={key}>
                  {str(content.intro) ? <p>{str(content.intro)}</p> : null}
                  <PassageCard reference={block.passages[0] ?? ''} />
                </div>
              );
            case 'insight':
              return (
                <div key={key}>
                  <p className={styles.previewStrong}>{str(content.title)}</p>
                  <p>{str(content.body)}</p>
                </div>
              );
            case 'reveal':
              return (
                <div key={key} className={styles.previewBox}>
                  <p className={styles.previewStrong}>{str(content.question)}</p>
                  {revealed.has(index) ? (
                    <p>{str(content.answer)}</p>
                  ) : (
                    <button
                      type="button"
                      className={styles.previewGhost}
                      onClick={() => setRevealed(new Set(revealed).add(index))}
                    >
                      {tt('studies.tapToReveal')}
                    </button>
                  )}
                </div>
              );
            case 'choice':
              return (
                <div key={key} className={styles.previewBox}>
                  <p className={styles.previewStrong}>{str(content.question)}</p>
                  {(Array.isArray(content.options) ? content.options : [])
                    .filter(
                      (option): option is string => typeof option === 'string' && option !== '',
                    )
                    .map((option, optionIndex) => (
                      <span key={optionIndex} className={styles.previewOption}>
                        {option}
                      </span>
                    ))}
                </div>
              );
            case 'journal':
              return (
                <div key={key} className={styles.previewBox}>
                  <p className={styles.previewStrong}>{str(content.prompt)}</p>
                  <div className={styles.previewTextarea}>{tt('studies.journalPlaceholder')}</div>
                </div>
              );
            case 'compare':
              return (
                <div key={key} className={styles.previewBox}>
                  <div className={styles.previewCompare}>
                    <PassageCard reference={block.passages[0] ?? ''} />
                    <PassageCard reference={block.passages[1] ?? ''} />
                  </div>
                  <p className={styles.previewStrong}>{str(content.question)}</p>
                </div>
              );
            case 'action':
              return (
                <div key={key} className={styles.previewAction}>
                  <p className={styles.previewStrong}>{tt('blockTypes.action')}</p>
                  <p>{str(content.text)}</p>
                </div>
              );
            case 'prayer':
              return (
                <div key={key} className={styles.previewBox}>
                  <p className={styles.previewStrong}>{tt('blockTypes.prayer')}</p>
                  <p className={styles.previewPrayer}>{str(content.text)}</p>
                </div>
              );
            case 'memory':
              return (
                <div key={key} className={styles.previewBox}>
                  <p className={styles.previewStrong}>{tt('blockTypes.memory')}</p>
                  {str(content.intro) ? <p>{str(content.intro)}</p> : null}
                  <PassageCard reference={block.passages[0] ?? ''} />
                </div>
              );
            case 'connect':
              return (
                <div key={key} className={styles.previewBox}>
                  <p>{str(content.text)}</p>
                  <span className={styles.previewButton}>{tt('studies.talkToSomeone')}</span>
                </div>
              );
          }
        })}
        {showComplete ? (
          <span className={styles.previewButton}>{tt('studies.completeDay')}</span>
        ) : null}
      </div>
    </div>
  );
}
