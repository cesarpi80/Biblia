import type { AppInfo } from '@bibleapp/shared';
import { getT } from '@/lib/i18n';
import styles from './forms.module.css';

/** "By signing up you accept…" with the configured legal pages (CLAUDE.md section 13). */
export async function LegalNotice({ info }: { info: AppInfo | null }) {
  if (!info?.termsUrl && !info?.privacyUrl) return null;
  const t = await getT();
  return (
    <p className={styles.legal}>
      {t('legal.notice')}{' '}
      {info.termsUrl ? (
        <a href={info.termsUrl} target="_blank" rel="noopener noreferrer">
          {t('legal.terms')}
        </a>
      ) : null}
      {info.termsUrl && info.privacyUrl ? ' · ' : null}
      {info.privacyUrl ? (
        <a href={info.privacyUrl} target="_blank" rel="noopener noreferrer">
          {t('legal.privacy')}
        </a>
      ) : null}
    </p>
  );
}
