import { churchSettingsSchema, LANGUAGE_MODES } from '@bibleapp/shared';
import { notFound } from 'next/navigation';
import { ImageUpload } from '@/components/panel/ImageUpload';
import { Notice } from '@/components/panel/Notice';
import styles from '@/components/panel/panel.module.css';
import { getT } from '@/lib/i18n';
import { apiGet, readNotice } from '@/lib/panel';
import { getCurrentUser } from '@/lib/session';
import { saveSettingsAction } from '../actions';

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; done?: string }>;
}) {
  if ((await getCurrentUser())?.role !== 'pastor') notFound();
  const [settings, t] = await Promise.all([
    apiGet('/church/settings', churchSettingsSchema),
    getT(),
  ]);
  if (!settings.ok) return <Notice notice={{ error: settings.error.code, done: false }} t={t} />;
  const church = settings.data;

  return (
    <>
      <h1>{t('panel.settings')}</h1>
      <Notice notice={readNotice(await searchParams)} t={t} />
      <form action={saveSettingsAction} className={`${styles.card} ${styles.form}`}>
        <label className={styles.field}>
          <span>{t('registerChurch.name')}</span>
          <input
            name="name"
            required
            maxLength={120}
            className={styles.input}
            defaultValue={church.name}
          />
        </label>
        <label className={styles.field}>
          <span>{t('registerChurch.city')}</span>
          <input
            name="city"
            required
            maxLength={80}
            className={styles.input}
            defaultValue={church.city}
          />
        </label>
        <label className={styles.field}>
          <span>{t('registerChurch.country')}</span>
          <input
            name="country"
            required
            maxLength={2}
            className={styles.input}
            defaultValue={church.country}
          />
        </label>
        <label className={styles.field}>
          <span>{t('registerChurch.languageMode')}</span>
          <select name="languageMode" defaultValue={church.languageMode}>
            {LANGUAGE_MODES.map((mode) => (
              <option key={mode} value={mode}>
                {t(`languageModes.${mode}`)}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          <span>{t('registerChurch.contactEmail')}</span>
          <input
            name="contactEmail"
            type="email"
            required
            className={styles.input}
            defaultValue={church.contactEmail}
          />
        </label>
        <label className={styles.field}>
          <span>{t('panel.givingUrl')}</span>
          {!church.givingEnabled ? (
            <span className={styles.hint}>{t('panel.givingDisabled')}</span>
          ) : null}
          <input
            name="givingUrl"
            type="url"
            className={styles.input}
            defaultValue={church.givingUrl ?? ''}
          />
        </label>
        <ImageUpload
          name="logoKey"
          kind="logo"
          label={t('panel.logo')}
          defaultUrl={church.logoUrl}
        />
        <div className={`${styles.actions} ${styles.wide}`}>
          <button type="submit" className={styles.primary}>
            {t('common.save')}
          </button>
        </div>
      </form>
    </>
  );
}
