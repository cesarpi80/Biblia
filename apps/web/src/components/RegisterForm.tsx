'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { useTranslation } from 'react-i18next';
import { type FormState, registerAction } from '@/app/actions';
import { Field } from './Field';
import styles from './forms.module.css';

export function RegisterForm() {
  const { t } = useTranslation();
  const [state, formAction, pending] = useActionState<FormState, FormData>(registerAction, {});
  const ageError = state.fields?.ageConfirmed;

  return (
    <form action={formAction} className={styles.form} noValidate>
      {state.error ? (
        <p role="alert" className={styles.formError}>
          {t(state.error)}
        </p>
      ) : null}
      <Field
        name="displayName"
        label={t('auth.displayName')}
        autoComplete="name"
        defaultValue={state.values?.displayName}
        error={state.fields?.displayName}
      />
      <Field
        name="email"
        type="email"
        label={t('auth.email')}
        autoComplete="email"
        defaultValue={state.values?.email}
        error={state.fields?.email}
      />
      <Field
        name="password"
        type="password"
        label={t('auth.password')}
        autoComplete="new-password"
        error={state.fields?.password}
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
        {pending ? t('common.loading') : t('auth.registerButton')}
      </button>
      <Link href="/login" className={styles.link}>
        {t('auth.haveAccount')}
      </Link>
    </form>
  );
}
