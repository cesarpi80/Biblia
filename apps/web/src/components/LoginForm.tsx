'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { useTranslation } from 'react-i18next';
import { type FormState, loginAction } from '@/app/actions';
import { Field } from './Field';
import styles from './forms.module.css';

export function LoginForm() {
  const { t } = useTranslation();
  const [state, formAction, pending] = useActionState<FormState, FormData>(loginAction, {});

  return (
    <form action={formAction} className={styles.form} noValidate>
      {state.error ? (
        <p role="alert" className={styles.formError}>
          {t(state.error)}
        </p>
      ) : null}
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
        autoComplete="current-password"
        error={state.fields?.password}
      />
      <button type="submit" className={styles.primaryButton} disabled={pending}>
        {pending ? t('common.loading') : t('auth.loginButton')}
      </button>
      <Link href="/register" className={styles.link}>
        {t('auth.noAccount')}
      </Link>
      <Link href="/register-church" className={styles.link}>
        {t('registerChurch.link')}
      </Link>
    </form>
  );
}
