import { adminCrisisResponseSchema, type CrisisResource } from '@bibleapp/shared';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Notice } from '@/components/panel/Notice';
import styles from '@/components/panel/panel.module.css';
import { getT } from '@/lib/i18n';
import { apiGet, readNotice } from '@/lib/panel';
import { getCurrentUser } from '@/lib/session';
import { deleteCrisisResourceAction, saveCrisisResourceAction } from './actions';

type T = Awaited<ReturnType<typeof getT>>;

function ResourceForm({ t, value }: { t: T; value?: CrisisResource }) {
  return (
    <form action={saveCrisisResourceAction} className={styles.form}>
      {value ? <input type="hidden" name="id" value={value.id} /> : null}
      <label className={styles.field}>
        <span>{t('crisis.country')}</span>
        <input
          name="country"
          required
          maxLength={2}
          pattern="[A-Za-z]{2}"
          defaultValue={value?.country}
          className={styles.input}
        />
      </label>
      <label className={styles.field}>
        <span>{t('crisis.name')}</span>
        <input
          name="name"
          required
          maxLength={120}
          defaultValue={value?.name}
          className={styles.input}
        />
      </label>
      <label className={styles.field}>
        <span>{t('crisis.phone')}</span>
        <input
          name="phone"
          type="tel"
          maxLength={40}
          defaultValue={value?.phone ?? ''}
          className={styles.input}
        />
      </label>
      <label className={styles.field}>
        <span>{t('crisis.url')}</span>
        <input
          name="url"
          type="url"
          maxLength={500}
          defaultValue={value?.url ?? ''}
          className={styles.input}
        />
      </label>
      <div className={styles.actions}>
        <button type="submit" className={styles.primary}>
          {value ? t('common.save') : t('crisis.add')}
        </button>
      </div>
    </form>
  );
}

export default async function CrisisResourcesPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; done?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (user.role !== 'super_admin') notFound();
  const [list, t, params] = await Promise.all([
    apiGet('/admin/crisis-resources', adminCrisisResponseSchema),
    getT(),
    searchParams,
  ]);

  return (
    <main className={`${styles.main} ${styles.centered}`}>
      <Link href="/dashboard" className={styles.back}>
        {t('web.backToDashboard')}
      </Link>
      <h1>{t('crisis.adminTitle')}</h1>
      <p className={styles.muted}>{t('crisis.adminIntro')}</p>
      <Notice notice={readNotice(params)} t={t} />
      <section className={styles.card} aria-labelledby="new-resource">
        <h2 id="new-resource">{t('crisis.add')}</h2>
        <ResourceForm t={t} />
      </section>
      {!list.ok ? (
        <Notice notice={{ error: list.error.code, done: false }} t={t} />
      ) : list.data.items.length === 0 ? (
        <p className={styles.muted}>{t('crisis.none')}</p>
      ) : (
        <ul className={styles.list}>
          {list.data.items.map((resource) => (
            <li key={resource.id} className={styles.item}>
              <h3>
                {resource.country} · {resource.name}
              </h3>
              <div className={styles.meta}>
                {resource.phone ? <span>{resource.phone}</span> : null}
                {resource.url ? <span>{resource.url}</span> : null}
              </div>
              <details className={styles.details}>
                <summary>{t('common.edit')}</summary>
                <ResourceForm t={t} value={resource} />
              </details>
              <form action={deleteCrisisResourceAction} className={styles.actions}>
                <input type="hidden" name="id" value={resource.id} />
                <button type="submit" className={styles.danger}>
                  {t('common.delete')}
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
