import type { TFunction } from 'i18next';
import type { PageNotice } from '@/lib/panel';
import styles from './panel.module.css';

export function Notice({ notice, t }: { notice: PageNotice; t: TFunction }) {
  if (notice.error) {
    return (
      <p role="alert" className={styles.error}>
        {t(notice.error)}
      </p>
    );
  }
  if (notice.done) {
    return (
      <p role="status" className={styles.done}>
        {t('panel.done')}
      </p>
    );
  }
  return null;
}
