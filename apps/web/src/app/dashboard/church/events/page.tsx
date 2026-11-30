import { type ChurchEvent, eventsResponseSchema } from '@bibleapp/shared';
import type { TFunction } from 'i18next';
import { LocalDateTime } from '@/components/panel/LocalDateTime';
import { Notice } from '@/components/panel/Notice';
import styles from '@/components/panel/panel.module.css';
import { getLocale, getT } from '@/lib/i18n';
import { apiGet, readNotice } from '@/lib/panel';
import { deleteEventAction, saveEventAction } from '../actions';

function EventForm({ t, value }: { t: TFunction; value?: ChurchEvent }) {
  return (
    <form action={saveEventAction} className={styles.form}>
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
      <LocalDateTime
        name="startsAt"
        label={t('panel.startsAt')}
        defaultValue={value?.startsAt}
        required
      />
      <LocalDateTime
        name="endsAt"
        label={t('panel.endsAt')}
        defaultValue={value?.endsAt}
        required
      />
      <label className={styles.field}>
        <span>{t('panel.location')}</span>
        <input
          name="location"
          maxLength={200}
          className={styles.input}
          defaultValue={value?.location}
        />
      </label>
      <label className={styles.check}>
        <input type="checkbox" name="allDay" defaultChecked={value?.allDay} />
        {t('panel.allDay')}
      </label>
      <label className={`${styles.field} ${styles.wide}`}>
        <span>{t('panel.description')}</span>
        <textarea name="description" maxLength={4000} defaultValue={value?.description} />
      </label>
      <div className={`${styles.actions} ${styles.wide}`}>
        <button type="submit" className={styles.primary}>
          {value ? t('common.save') : t('panel.create')}
        </button>
      </div>
    </form>
  );
}

export default async function EventsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; done?: string }>;
}) {
  const [list, t, locale] = await Promise.all([
    apiGet('/church/events', eventsResponseSchema),
    getT(),
    getLocale(),
  ]);
  const notice = readNotice(await searchParams);
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeStyle: 'short' });
  const dateOnly = new Intl.DateTimeFormat(locale, { dateStyle: 'full' });

  return (
    <>
      <h1>{t('panel.events')}</h1>
      <Notice notice={notice} t={t} />
      <section className={styles.card} aria-labelledby="new-event">
        <h2 id="new-event">{t('panel.newEvent')}</h2>
        <EventForm t={t} />
      </section>
      {!list.ok ? (
        <Notice notice={{ error: list.error.code, done: false }} t={t} />
      ) : list.data.events.length === 0 ? (
        <p className={styles.muted}>{t('panel.noEvents')}</p>
      ) : (
        <ul className={styles.list}>
          {list.data.events.map((event) => (
            <li key={event.id} className={styles.item}>
              <h3>{event.title}</h3>
              <div className={styles.meta}>
                <span>{(event.allDay ? dateOnly : dateTime).format(new Date(event.startsAt))}</span>
                {event.location ? <span>{event.location}</span> : null}
              </div>
              {event.description ? <p>{event.description}</p> : null}
              <details className={styles.details}>
                <summary>{t('common.edit')}</summary>
                <EventForm t={t} value={event} />
              </details>
              <form action={deleteEventAction} className={styles.actions}>
                <input type="hidden" name="id" value={event.id} />
                <button type="submit" className={styles.danger}>
                  {t('common.delete')}
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
