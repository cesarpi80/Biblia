import { churchDashboardSchema } from '@bibleapp/shared';
import { Notice } from '@/components/panel/Notice';
import styles from '@/components/panel/panel.module.css';
import { getT } from '@/lib/i18n';
import { apiGet } from '@/lib/panel';

export default async function ChurchHomePage() {
  const [stats, t] = await Promise.all([
    apiGet('/church/dashboard', churchDashboardSchema),
    getT(),
  ]);
  if (!stats.ok) return <Notice notice={{ error: stats.error.code, done: false }} t={t} />;
  const { members, activeMembers, openPrayers, openContacts, openReports, topSeries } = stats.data;
  const cards = [
    { label: t('panel.statMembers'), value: members },
    { label: t('panel.statActive'), value: activeMembers },
    { label: t('panel.statPrayers'), value: openPrayers },
    { label: t('panel.statContacts'), value: openContacts },
    { label: t('panel.statReports'), value: openReports },
  ];
  return (
    <>
      <h1>{t('panel.home')}</h1>
      <dl className={styles.stats}>
        {cards.map((card) => (
          <div key={card.label} className={styles.stat}>
            <dt>{card.label}</dt>
            <dd>{card.value}</dd>
          </div>
        ))}
      </dl>
      <section className={styles.card} aria-labelledby="top-series">
        <h2 id="top-series">{t('panel.topSeries')}</h2>
        {topSeries.length === 0 ? (
          <p className={styles.muted}>{t('panel.noData')}</p>
        ) : (
          <ol>
            {topSeries.map((series) => (
              <li key={series.id}>
                {series.title} — {t('panel.starts', { count: series.starts })}
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}
