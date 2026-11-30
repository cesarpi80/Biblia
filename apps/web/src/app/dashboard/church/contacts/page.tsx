import { contactRequestsResponseSchema } from '@bibleapp/shared';
import { notFound } from 'next/navigation';
import { Notice } from '@/components/panel/Notice';
import styles from '@/components/panel/panel.module.css';
import { getLocale, getT } from '@/lib/i18n';
import { apiGet, readNotice } from '@/lib/panel';
import { getCurrentUser } from '@/lib/session';
import { setContactStatusAction } from '../actions';

export default async function ContactsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; done?: string }>;
}) {
  if ((await getCurrentUser())?.role !== 'pastor') notFound();
  const [list, t, locale] = await Promise.all([
    apiGet('/church/contact-requests', contactRequestsResponseSchema),
    getT(),
    getLocale(),
  ]);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <>
      <h1>{t('panel.contacts')}</h1>
      <p className={styles.muted}>{t('panel.contactsIntro')}</p>
      <Notice notice={readNotice(await searchParams)} t={t} />
      {!list.ok ? (
        <Notice notice={{ error: list.error.code, done: false }} t={t} />
      ) : list.data.requests.length === 0 ? (
        <p className={styles.muted}>{t('panel.noContacts')}</p>
      ) : (
        <ul className={styles.list}>
          {list.data.requests.map((request) => (
            <li key={request.id} className={styles.item}>
              <h3>{request.userName}</h3>
              <div className={styles.meta}>
                <a href={`mailto:${request.userEmail}`}>{request.userEmail}</a>
                <span>{t(request.locale === 'es' ? 'common.spanish' : 'common.english')}</span>
                <span>{date.format(new Date(request.createdAt))}</span>
                <span className={styles.badge}>{t(`panel.contactStatuses.${request.status}`)}</span>
              </div>
              <p>{request.message}</p>
              <form action={setContactStatusAction} className={styles.actions}>
                <input type="hidden" name="id" value={request.id} />
                <input
                  type="hidden"
                  name="status"
                  value={request.status === 'open' ? 'handled' : 'open'}
                />
                <button type="submit" className={styles.secondary}>
                  {request.status === 'open' ? t('panel.markHandled') : t('prayer.reopen')}
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
