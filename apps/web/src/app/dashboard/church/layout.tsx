import { myChurchResponseSchema } from '@bibleapp/shared';
import { notFound, redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { PanelNav } from '@/components/panel/PanelNav';
import styles from '@/components/panel/panel.module.css';
import { getT } from '@/lib/i18n';
import { apiGet } from '@/lib/panel';
import { getCurrentUser } from '@/lib/session';

/** Church panel for pastors and leaders. The API enforces every permission again. */
export default async function ChurchPanelLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if ((user.role !== 'pastor' && user.role !== 'leader') || !user.churchId) notFound();
  const [mine, t] = await Promise.all([apiGet('/me/church', myChurchResponseSchema), getT()]);
  if (!mine.ok || !mine.data.church) {
    return (
      <main className={styles.main}>
        <p role="alert" className={styles.error}>
          {t(mine.ok ? 'errors.churchNotApproved' : mine.error.code)}
        </p>
      </main>
    );
  }

  const isPastor = user.role === 'pastor';
  const items = [
    { href: '/dashboard/church', label: t('panel.home') },
    { href: '/dashboard/church/announcements', label: t('panel.announcements') },
    { href: '/dashboard/church/events', label: t('panel.events') },
    { href: '/dashboard/church/prayers', label: t('panel.prayers') },
    ...(isPastor
      ? [
          { href: '/dashboard/church/sermons', label: t('panel.sermons') },
          { href: '/dashboard/church/contacts', label: t('panel.contacts') },
          { href: '/dashboard/church/reports', label: t('panel.reports') },
        ]
      : []),
    { href: '/dashboard/church/members', label: t('panel.members') },
    ...(isPastor ? [{ href: '/dashboard/church/settings', label: t('panel.settings') }] : []),
    { href: '/dashboard', label: t('web.backToDashboard') },
  ];

  return (
    <div className={styles.shell}>
      <aside className={styles.side}>
        <p className={styles.churchName}>{mine.data.church.name}</p>
        <PanelNav items={items} />
      </aside>
      <main className={styles.main}>{children}</main>
    </div>
  );
}
