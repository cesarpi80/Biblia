import { redirect } from 'next/navigation';
import { AuthLayout } from '@/components/AuthLayout';
import { LegalNotice } from '@/components/LegalNotice';
import { RegisterChurchForm } from '@/components/RegisterChurchForm';
import { getAppInfo } from '@/lib/app-info';
import { getT } from '@/lib/i18n';
import { getCurrentUser } from '@/lib/session';

export default async function RegisterChurchPage() {
  if (await getCurrentUser()) redirect('/dashboard');
  const [t, info] = await Promise.all([getT(), getAppInfo()]);
  return (
    <AuthLayout title={t('registerChurch.title')}>
      <RegisterChurchForm />
      <LegalNotice info={info} />
    </AuthLayout>
  );
}
