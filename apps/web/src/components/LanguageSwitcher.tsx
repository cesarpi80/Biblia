import { LOCALES } from '@bibleapp/shared';
import { setLocaleAction } from '@/app/actions';
import { getLocale, getT } from '@/lib/i18n';
import styles from './forms.module.css';

const LABEL_KEY = { es: 'common.spanish', en: 'common.english' } as const;

export async function LanguageSwitcher() {
  const [locale, t] = await Promise.all([getLocale(), getT()]);
  return (
    <form
      action={setLocaleAction}
      className={styles.languageSwitcher}
      aria-label={t('common.language')}
    >
      {LOCALES.map((option) => (
        <button
          key={option}
          type="submit"
          name="locale"
          value={option}
          aria-pressed={option === locale}
          className={styles.languageButton}
        >
          {t(LABEL_KEY[option])}
        </button>
      ))}
    </form>
  );
}
