import { redirect } from 'next/navigation';
import { AuthLayout } from '@/components/AuthLayout';
import { LegalNotice } from '@/components/LegalNotice';
import { RegisterForm } from '@/components/RegisterForm';
import { getAppInfo } from '@/lib/app-info';
import { getT } from '@/lib/i18n';
import { getCurrentUser } from '@/lib/session';

export default async function RegisterPage() {
  if (await getCurrentUser()) redirect('/dashboard');
  const [t, info] = await Promise.all([getT(), getAppInfo()]);
  return (
    <AuthLayout title={t('auth.registerTitle')}>
      <RegisterForm />
      <LegalNotice info={info} />
    </AuthLayout>
  );
}
