'use client';

import { LANGUAGE_MODES } from '@bibleapp/shared';
import Link from 'next/link';
import { useActionState } from 'react';
import { useTranslation } from 'react-i18next';
import type { FormState } from '@/app/actions';
import { registerChurchAction } from '@/app/register-church/actions';
import { Field } from './Field';
import styles from './forms.module.css';

export function RegisterChurchForm() {
  const { t } = useTranslation();
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    registerChurchAction,
    {},
  );
  const value = (name: string) => state.values?.[name];
  const error = (name: string) => state.fields?.[name];
  const ageError = error('ageConfirmed');

  return (
    <form action={formAction} className={styles.form} noValidate>
      <p className={styles.label}>{t('registerChurch.intro')}</p>
      {state.error ? (
        <p role="alert" className={styles.formError}>
          {t(state.error)}
        </p>
      ) : null}

      <h2 className={styles.label}>{t('registerChurch.churchSection')}</h2>
      <Field
        name="name"
        label={t('registerChurch.name')}
        defaultValue={value('name')}
        error={error('name')}
      />
      <Field
        name="city"
        label={t('registerChurch.city')}
        autoComplete="address-level2"
        defaultValue={value('city')}
        error={error('city')}
      />
      <Field
        name="country"
        label={t('registerChurch.country')}
        maxLength={2}
        autoComplete="country"
        defaultValue={value('country')}
        error={error('country')}
      />
      <div className={styles.field}>
        <label htmlFor="languageMode" className={styles.label}>
          {t('registerChurch.languageMode')}
        </label>
        <select
          id="languageMode"
          name="languageMode"
          className={styles.input}
          defaultValue={value('languageMode') ?? 'es'}
        >
          {LANGUAGE_MODES.map((mode) => (
            <option key={mode} value={mode}>
              {t(`languageModes.${mode}`)}
            </option>
          ))}
        </select>
      </div>
      <Field
        name="contactEmail"
        type="email"
        label={t('registerChurch.contactEmail')}
        defaultValue={value('contactEmail')}
        error={error('contactEmail')}
      />

      <h2 className={styles.label}>{t('registerChurch.pastorSection')}</h2>
      <Field
        name="displayName"
        label={t('auth.displayName')}
        autoComplete="name"
        defaultValue={value('displayName')}
        error={error('displayName')}
      />
      <Field
        name="email"
        type="email"
        label={t('auth.email')}
        autoComplete="email"
        defaultValue={value('email')}
        error={error('email')}
      />
      <Field
        name="password"
        type="password"
        label={t('auth.password')}
        autoComplete="new-password"
        error={error('password')}
      />
      <div className={styles.checkboxRow}>
        <input
          id="ageConfirmed"
          name="ageConfirmed"
          type="checkbox"
          className={styles.checkbox}
          aria-invalid={ageError ? true : undefined}
          aria-describedby={ageError ? 'ageConfirmed-error' : undefined}
        />
        <label htmlFor="ageConfirmed">{t('auth.ageConfirmation')}</label>
      </div>
      {ageError ? (
        <p id="ageConfirmed-error" className={styles.fieldError}>
          {t(ageError)}
        </p>
      ) : null}
      <button type="submit" className={styles.primaryButton} disabled={pending}>
        {pending ? t('common.loading') : t('registerChurch.submit')}
      </button>
      <Link href="/login" className={styles.link}>
        {t('auth.haveAccount')}
      </Link>
    </form>
  );
}
