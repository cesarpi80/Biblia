import { redirect } from 'next/navigation';
import { AuthLayout } from '@/components/AuthLayout';
import { RegisterChurchForm } from '@/components/RegisterChurchForm';
import { getT } from '@/lib/i18n';
import { getCurrentUser } from '@/lib/session';

export default async function RegisterChurchPage() {
  if (await getCurrentUser()) redirect('/dashboard');
  const t = await getT();
  return (
    <AuthLayout title={t('registerChurch.title')}>
      <RegisterChurchForm />
    </AuthLayout>
  );
}
