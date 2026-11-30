import { type Announcement, announcementsResponseSchema } from '@bibleapp/shared';
import type { TFunction } from 'i18next';
import { ImageUpload } from '@/components/panel/ImageUpload';
import { LocalDateTime } from '@/components/panel/LocalDateTime';
import { Notice } from '@/components/panel/Notice';
import styles from '@/components/panel/panel.module.css';
import { getLocale, getT } from '@/lib/i18n';
import { apiGet, readNotice } from '@/lib/panel';
import { deleteAnnouncementAction, saveAnnouncementAction } from '../actions';

function AnnouncementForm({ t, value }: { t: TFunction; value?: Announcement }) {
  return (
    <form action={saveAnnouncementAction} className={styles.form}>
      {value ? <input type="hidden" name="id" value={value.id} /> : null}
      <label className={`${styles.field} ${styles.wide}`}>
        <span>{t('panel.title')}</span>
        <input
          name="title"
          required
          maxLength={120}
          className={styles.input}
          defaultValue={value?.title}
        />
      </label>
      <label className={`${styles.field} ${styles.wide}`}>
        <span>{t('panel.body')}</span>
        <textarea name="body" required maxLength={4000} defaultValue={value?.body} />
      </label>
      <LocalDateTime
        name="publishAt"
        label={t('panel.publishAt')}
        hint={t('panel.publishAtHint')}
        defaultValue={value?.publishAt}
      />
      <LocalDateTime
        name="expiresAt"
        label={t('panel.expiresAt')}
        defaultValue={value?.expiresAt}
      />
      <ImageUpload
        name="imageKey"
        kind="announcement"
        label={t('panel.image')}
        defaultKey={value?.imageKey}
        defaultUrl={value?.imageUrl}
      />
      <label className={styles.check}>
        <input type="checkbox" name="pinned" defaultChecked={value?.pinned} />
        {t('panel.pinned')}
      </label>
      <div className={`${styles.actions} ${styles.wide}`}>
        <button type="submit" className={styles.primary}>
          {value ? t('common.save') : t('panel.publish')}
        </button>
      </div>
    </form>
  );
}

export default async function AnnouncementsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; done?: string }>;
}) {
  const [list, t, locale] = await Promise.all([
    apiGet('/church/announcements?all=true', announcementsResponseSchema),
    getT(),
    getLocale(),
  ]);
  const notice = readNotice(await searchParams);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const now = Date.now();

  return (
    <>
      <h1>{t('panel.announcements')}</h1>
      <Notice notice={notice} t={t} />
      <section className={styles.card} aria-labelledby="new-announcement">
        <h2 id="new-announcement">{t('panel.newAnnouncement')}</h2>
        <AnnouncementForm t={t} />
      </section>
      {!list.ok ? (
        <Notice notice={{ error: list.error.code, done: false }} t={t} />
      ) : list.data.announcements.length === 0 ? (
        <p className={styles.muted}>{t('panel.noAnnouncements')}</p>
      ) : (
        <ul className={styles.list}>
          {list.data.announcements.map((item) => {
            const scheduled = Date.parse(item.publishAt) > now;
            const expired = item.expiresAt !== null && Date.parse(item.expiresAt) <= now;
            return (
              <li key={item.id} className={styles.item}>
                <h3>{item.title}</h3>
                <div className={styles.meta}>
                  <span>{date.format(new Date(item.publishAt))}</span>
                  {item.authorName ? <span>{t('panel.by', { name: item.authorName })}</span> : null}
                  {item.pinned ? (
                    <span className={styles.badge}>{t('panel.pinnedBadge')}</span>
                  ) : null}
                  {scheduled ? <span className={styles.badge}>{t('panel.scheduled')}</span> : null}
                  {expired ? <span className={styles.badge}>{t('panel.expired')}</span> : null}
                </div>
                {item.imageUrl ? (
                  <img src={item.imageUrl} alt="" className={styles.preview} />
                ) : null}
                <p>{item.body}</p>
                <details className={styles.details}>
                  <summary>{t('common.edit')}</summary>
                  <AnnouncementForm t={t} value={item} />
                </details>
                <form action={deleteAnnouncementAction} className={styles.actions}>
                  <input type="hidden" name="id" value={item.id} />
                  <button type="submit" className={styles.danger}>
                    {t('common.delete')}
                  </button>
                </form>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
