import type { ReactNode } from 'react';
import { z } from 'zod';
import { getAppInfo } from '@/lib/app-info';
import { getLocale, getT } from '@/lib/i18n';
import { LanguageSwitcher } from './LanguageSwitcher';
import styles from './legal-document.module.css';

/** Date shown on both documents; change it whenever their text changes. */
const UPDATED_ON = new Date('2026-12-03T12:00:00Z');

export type LegalKind = 'privacy' | 'terms';

const documentSchema = z.object({
  title: z.string(),
  intro: z.string(),
  sections: z.record(z.string(), z.object({ heading: z.string(), body: z.string() })),
});

/** Lines starting with "- " become a list; any other line is a paragraph. */
function renderBody(body: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let items: string[] = [];
  const flush = () => {
    if (items.length === 0) return;
    nodes.push(
      <ul key={nodes.length}>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>,
    );
    items = [];
  };
  for (const line of body.split('\n')) {
    if (line.startsWith('- ')) {
      items.push(line.slice(2));
    } else {
      flush();
      nodes.push(<p key={nodes.length}>{line}</p>);
    }
  }
  flush();
  return nodes;
}

export async function legalTitle(kind: LegalKind): Promise<string> {
  const t = await getT();
  return t(`legalPages.${kind}.title`);
}

/** Privacy policy or terms of use, linked from sign-up and the app (CLAUDE.md section 13). */
export async function LegalDocument({ kind }: { kind: LegalKind }) {
  const [t, locale, info] = await Promise.all([getT(), getLocale(), getAppInfo()]);
  const doc = documentSchema.parse(t(`legalPages.${kind}`, { returnObjects: true }));
  const updated = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(
    UPDATED_ON,
  );

  return (
    <main className={styles.page}>
      <article className={styles.column}>
        <p className={styles.brand}>{t('common.appName')}</p>
        <h1 className={styles.title}>{doc.title}</h1>
        <p className={styles.updated}>{t('legalPages.updated', { date: updated })}</p>
        <p>{doc.intro}</p>
        {Object.entries(doc.sections).map(([key, section]) => (
          <section key={key}>
            <h2 className={styles.heading}>{section.heading}</h2>
            {renderBody(section.body)}
          </section>
        ))}
        {info?.feedbackEmail ? (
          <p className={styles.contact}>{t('legalPages.contact', { email: info.feedbackEmail })}</p>
        ) : null}
        <LanguageSwitcher />
      </article>
    </main>
  );
}
