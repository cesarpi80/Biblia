import Link from 'next/link';
import { redirect } from 'next/navigation';
import { myChurchResponseSchema } from '@bibleapp/shared';
import { logoutAction } from '@/app/actions';
import { getT } from '@/lib/i18n';
import { apiGet } from '@/lib/panel';
import { getCurrentUser } from '@/lib/session';
import styles from './dashboard.module.css';

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const t = await getT();
  const mine =
    user.role === 'super_admin' ? null : await apiGet('/me/church', myChurchResponseSchema);
  const application = mine?.ok ? mine.data.application : null;
  const churchName = mine?.ok ? mine.data.church?.name : undefined;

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
          {churchName ? (
            <>
              <dt>{t('nav.church')}</dt>
              <dd>{churchName}</dd>
            </>
          ) : null}
        </dl>
        {application ? (
          <section className={styles.notice} role="status">
            <strong>{t('registerChurch.pendingTitle')}</strong>
            <span>{t('registerChurch.pendingBody', { church: application.name })}</span>
          </section>
        ) : null}
        <nav className={styles.nav}>
          {(user.role === 'pastor' || user.role === 'leader') && churchName ? (
            <Link href="/dashboard/church">{t('panel.link')}</Link>
          ) : null}
          {user.role === 'super_admin' ? (
            <Link href="/dashboard/admin/churches">{t('admin.churchesLink')}</Link>
          ) : null}
          {user.role === 'super_admin' || (user.role === 'pastor' && user.churchId) ? (
            <Link href="/dashboard/series">{t('editor.link')}</Link>
          ) : null}
          {user.role === 'super_admin' ? (
            <Link href="/dashboard/bible-usage">{t('web.bibleUsageLink')}</Link>
          ) : null}
          {user.role === 'super_admin' ? (
            <Link href="/dashboard/admin/monthly-book">{t('monthlyBook.title')}</Link>
          ) : null}
          {user.role === 'super_admin' ? (
            <Link href="/dashboard/admin/crisis">{t('crisis.adminTitle')}</Link>
          ) : null}
        </nav>
      </main>
    </div>
  );
}
