import type { ReactNode } from 'react';
import { getT } from '@/lib/i18n';
import styles from './auth-layout.module.css';
import { LanguageSwitcher } from './LanguageSwitcher';

export async function AuthLayout({ title, children }: { title: string; children: ReactNode }) {
  const t = await getT();
  return (
    <main className={styles.page}>
      <div className={styles.column}>
        <p className={styles.brand}>{t('common.appName')}</p>
        <section className={styles.card}>
          <h1 className={styles.title}>{title}</h1>
          {children}
        </section>
        <LanguageSwitcher />
      </div>
    </main>
  );
}
