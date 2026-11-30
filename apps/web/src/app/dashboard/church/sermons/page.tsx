import { churchSettingsSchema, sermonsResponseSchema } from '@bibleapp/shared';
import { notFound } from 'next/navigation';
import { Notice } from '@/components/panel/Notice';
import styles from '@/components/panel/panel.module.css';
import { getLocale, getT } from '@/lib/i18n';
import { apiGet, readNotice } from '@/lib/panel';
import { getCurrentUser } from '@/lib/session';
import { connectChannelAction, disconnectChannelAction, setSermonHiddenAction } from '../actions';

export default async function SermonsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; done?: string }>;
}) {
  if ((await getCurrentUser())?.role !== 'pastor') notFound();
  const [settings, list, t, locale] = await Promise.all([
    apiGet('/church/settings', churchSettingsSchema),
    apiGet('/church/sermons?all=true', sermonsResponseSchema),
    getT(),
    getLocale(),
  ]);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  const channelId = settings.ok ? settings.data.youtubeChannelId : null;

  return (
    <>
      <h1>{t('panel.sermons')}</h1>
      <Notice notice={readNotice(await searchParams)} t={t} />
      <section className={styles.card} aria-labelledby="channel">
        <h2 id="channel">{t('panel.channelTitle')}</h2>
        {channelId ? (
          <div className={styles.actions}>
            <p>{t('panel.channelConnected', { id: channelId })}</p>
            <form action={disconnectChannelAction}>
              <button type="submit" className={styles.danger}>
                {t('panel.disconnect')}
              </button>
            </form>
          </div>
        ) : null}
        <form action={connectChannelAction} className={styles.form}>
          <label className={`${styles.field} ${styles.wide}`}>
            <span>{t('panel.channelUrl')}</span>
            <span className={styles.hint}>{t('panel.channelHint')}</span>
            <input name="url" required maxLength={300} className={styles.input} />
          </label>
          <div className={styles.actions}>
            <button type="submit" className={styles.primary}>
              {t('panel.connect')}
            </button>
          </div>
        </form>
        <p className={styles.muted}>{t('panel.syncNote')}</p>
      </section>
      {!list.ok ? (
        <Notice notice={{ error: list.error.code, done: false }} t={t} />
      ) : list.data.sermons.length === 0 ? (
        <p className={styles.muted}>{t('panel.noSermons')}</p>
      ) : (
        <table className={styles.table}>
          <tbody>
            {list.data.sermons.map((sermon) => (
              <tr key={sermon.id}>
                <td>
                  {sermon.thumbnailUrl ? (
                    <img src={sermon.thumbnailUrl} alt="" className={styles.thumb} />
                  ) : null}
                </td>
                <td>
                  <strong>{sermon.title}</strong>
                  <div className={styles.meta}>
                    <span>{date.format(new Date(sermon.publishedAt))}</span>
                    {sermon.hidden ? (
                      <span className={styles.badge}>{t('panel.hidden')}</span>
                    ) : null}
                  </div>
                </td>
                <td>
                  <form action={setSermonHiddenAction}>
                    <input type="hidden" name="id" value={sermon.id} />
                    <input type="hidden" name="hidden" value={sermon.hidden ? 'false' : 'true'} />
                    <button type="submit" className={styles.secondary}>
                      {sermon.hidden ? t('panel.show') : t('prayer.hide')}
                    </button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
