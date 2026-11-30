import { adminChurchesResponseSchema, CHURCH_STATUSES, churchStatusSchema } from '@bibleapp/shared';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Notice } from '@/components/panel/Notice';
import styles from '@/components/panel/panel.module.css';
import { getLocale, getT } from '@/lib/i18n';
import { apiGet, readNotice } from '@/lib/panel';
import { getCurrentUser } from '@/lib/session';
import { setChurchStatusAction } from './actions';

export default async function AdminChurchesPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; done?: string; status?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (user.role !== 'super_admin') notFound();
  const params = await searchParams;
  const parsed = churchStatusSchema.safeParse(params.status ?? 'pending');
  const status = parsed.success ? parsed.data : 'pending';
  const [list, t, locale] = await Promise.all([
    apiGet(`/admin/churches?status=${status}`, adminChurchesResponseSchema),
    getT(),
    getLocale(),
  ]);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });

  const statusButton = (id: string, next: 'approved' | 'suspended', label: string) => (
    <form action={setChurchStatusAction}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={next} />
      <input type="hidden" name="from" value={status} />
      <button type="submit" className={next === 'approved' ? styles.primary : styles.danger}>
        {label}
      </button>
    </form>
  );

  return (
    <main className={`${styles.main} ${styles.centered}`}>
      <Link href="/dashboard" className={styles.back}>
        {t('web.backToDashboard')}
      </Link>
      <h1>{t('admin.title')}</h1>
      <Notice notice={readNotice(params)} t={t} />
      <nav className={styles.tabs}>
        {CHURCH_STATUSES.map((value) => (
          <Link
            key={value}
            href={`/dashboard/admin/churches?status=${value}`}
            aria-current={value === status ? 'page' : undefined}
          >
            {t(`admin.statuses.${value}`)}
          </Link>
        ))}
      </nav>
      {!list.ok ? (
        <Notice notice={{ error: list.error.code, done: false }} t={t} />
      ) : list.data.churches.length === 0 ? (
        <p className={styles.muted}>{t('admin.noChurches')}</p>
      ) : (
        <ul className={styles.list}>
          {list.data.churches.map((church) => (
            <li key={church.id} className={styles.item}>
              <h3>{church.name}</h3>
              <div className={styles.meta}>
                <span>
                  {church.city}, {church.country}
                </span>
                <span>{t(`languageModes.${church.languageMode}`)}</span>
                <span>{date.format(new Date(church.createdAt))}</span>
                <span>{t('admin.members', { count: church.members })}</span>
              </div>
              <dl>
                <dt>{t('admin.applicant')}</dt>
                <dd>
                  {church.applicant
                    ? `${church.applicant.displayName} · ${church.applicant.email}`
                    : '—'}
                </dd>
                <dt>{t('registerChurch.contactEmail')}</dt>
                <dd>{church.contactEmail}</dd>
              </dl>
              <div className={styles.actions}>
                {church.status !== 'approved'
                  ? statusButton(
                      church.id,
                      'approved',
                      church.status === 'pending' ? t('admin.approve') : t('admin.reactivate'),
                    )
                  : null}
                {church.status !== 'suspended'
                  ? statusButton(church.id, 'suspended', t('admin.suspend'))
                  : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
