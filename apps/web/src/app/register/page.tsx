import { redirect } from 'next/navigation';
import { AuthLayout } from '@/components/AuthLayout';
import { RegisterForm } from '@/components/RegisterForm';
import { getT } from '@/lib/i18n';
import { getCurrentUser } from '@/lib/session';

export default async function RegisterPage() {
  if (await getCurrentUser()) redirect('/dashboard');
  const t = await getT();
  return (
    <AuthLayout title={t('auth.registerTitle')}>
      <RegisterForm />
    </AuthLayout>
  );
}
