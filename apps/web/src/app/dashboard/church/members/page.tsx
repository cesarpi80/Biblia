import { churchMembersResponseSchema, churchSettingsSchema } from '@bibleapp/shared';
import QRCode from 'qrcode';
import { Notice } from '@/components/panel/Notice';
import styles from '@/components/panel/panel.module.css';
import { PrintButton } from '@/components/panel/PrintButton';
import { getLocale, getT } from '@/lib/i18n';
import { apiGet, readNotice } from '@/lib/panel';
import { getCurrentUser } from '@/lib/session';
import { regenerateJoinCodeAction, setMemberRoleAction } from '../actions';

export default async function MembersPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; done?: string }>;
}) {
  const user = await getCurrentUser();
  const isPastor = user?.role === 'pastor';
  const [members, settings, t, locale] = await Promise.all([
    apiGet('/church/members', churchMembersResponseSchema),
    apiGet('/church/settings', churchSettingsSchema),
    getT(),
    getLocale(),
  ]);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  // The QR holds the app's deep link; the code below it works when typed in the app too.
  const qr = settings.ok
    ? await QRCode.toString(settings.data.joinLink, { type: 'svg', margin: 1, width: 260 })
    : null;

  return (
    <>
      <h1>{t('panel.members')}</h1>
      <Notice notice={readNotice(await searchParams)} t={t} />
      {settings.ok && qr ? (
        <section className={styles.card} aria-labelledby="join-code">
          <h2 id="join-code" className={styles.noPrint}>
            {t('panel.joinCode')}
          </h2>
          <div className={styles.printable}>
            <h2>{t('panel.qrTitle', { church: settings.data.name })}</h2>
            {/* SVG generated on the server from our own join link. */}
            <div dangerouslySetInnerHTML={{ __html: qr }} />
            <p className={styles.code}>{settings.data.joinCode}</p>
            <p>{t('panel.qrInstructions')}</p>
          </div>
          <div className={`${styles.actions} ${styles.noPrint}`}>
            <PrintButton label={t('panel.printQr')} />
            {isPastor ? (
              <form action={regenerateJoinCodeAction}>
                <button type="submit" className={styles.danger}>
                  {t('panel.regenerate')}
                </button>
              </form>
            ) : null}
          </div>
          {isPastor ? (
            <p className={`${styles.muted} ${styles.noPrint}`}>{t('panel.regenerateHint')}</p>
          ) : null}
        </section>
      ) : null}

      {!members.ok ? (
        <Notice notice={{ error: members.error.code, done: false }} t={t} />
      ) : (
        <table className={styles.table}>
          <thead>
            <tr>
              <th>{t('auth.displayName')}</th>
              <th>{t('auth.email')}</th>
              <th>{t('profile.role')}</th>
              <th>{t('panel.joined')}</th>
              {isPastor ? <th aria-label={t('common.edit')} /> : null}
            </tr>
          </thead>
          <tbody>
            {members.data.members.map((person) => (
              <tr key={person.id}>
                <td>{person.displayName}</td>
                <td>{person.email}</td>
                <td>{t(`profile.roles.${person.role}`)}</td>
                <td>{date.format(new Date(person.joinedAt))}</td>
                {isPastor ? (
                  <td>
                    {person.role === 'member' || person.role === 'leader' ? (
                      <form action={setMemberRoleAction}>
                        <input type="hidden" name="id" value={person.id} />
                        <input
                          type="hidden"
                          name="role"
                          value={person.role === 'member' ? 'leader' : 'member'}
                        />
                        <button type="submit" className={styles.secondary}>
                          {person.role === 'member' ? t('panel.makeLeader') : t('panel.makeMember')}
                        </button>
                      </form>
                    ) : null}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
