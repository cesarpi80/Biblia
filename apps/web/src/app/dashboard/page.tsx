import Link from 'next/link';
import { redirect } from 'next/navigation';
import { logoutAction } from '@/app/actions';
import { getT } from '@/lib/i18n';
import { getCurrentUser } from '@/lib/session';
import styles from './dashboard.module.css';

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const t = await getT();

  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <span className={styles.brand}>{t('common.appName')}</span>
        <form action={logoutAction}>
          <button type="submit" className={styles.logout}>
            {t('auth.logout')}
          </button>
        </form>
      </header>
      <main className={styles.main}>
        <h1>{t('auth.welcome', { name: user.displayName })}</h1>
        <p className={styles.intro}>{t('web.dashboardIntro')}</p>
        <dl className={styles.card}>
          <dt>{t('profile.email')}</dt>
          <dd>{user.email}</dd>
          <dt>{t('profile.role')}</dt>
          <dd>{t(`profile.roles.${user.role}`)}</dd>
        </dl>
        <nav className={styles.nav}>
          {user.role === 'super_admin' || (user.role === 'pastor' && user.churchId) ? (
            <Link href="/dashboard/series">{t('editor.link')}</Link>
          ) : null}
          {user.role === 'super_admin' ? (
            <Link href="/dashboard/bible-usage">{t('web.bibleUsageLink')}</Link>
          ) : null}
        </nav>
      </main>
    </div>
  );
}
