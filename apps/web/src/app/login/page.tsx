import { redirect } from 'next/navigation';
import { AuthLayout } from '@/components/AuthLayout';
import { LoginForm } from '@/components/LoginForm';
import { getT } from '@/lib/i18n';
import { getCurrentUser } from '@/lib/session';

export default async function LoginPage() {
  if (await getCurrentUser()) redirect('/dashboard');
  const t = await getT();
  return (
    <AuthLayout title={t('auth.loginTitle')}>
      <LoginForm />
    </AuthLayout>
  );
}
