import { colors, spacing } from '@bibleapp/ui-tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { Award } from 'lucide-react-native';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { useCurrentUser } from '@/lib/auth';

export default function SeriesCompletedScreen() {
  const { t } = useTranslation();
  const { streak, suggestionId, suggestionTitle } = useLocalSearchParams<{
    id: string;
    streak?: string;
    suggestionId?: string;
    suggestionTitle?: string;
  }>();
  const streakDays = Number.parseInt(streak ?? '0', 10) || 0;
  const user = useCurrentUser();

  return (
    <Screen>
      <View style={{ alignItems: 'center', paddingVertical: spacing(6) }}>
        <Award color={colors.community.main} size={64} strokeWidth={1.5} />
      </View>
      <AppText variant="title" style={{ textAlign: 'center' }}>
        {t('studies.seriesCompletedTitle')}
      </AppText>
      {streakDays > 0 ? (
        <AppText variant="secondary" style={{ textAlign: 'center' }}>
          {streakDays === 1 ? t('studies.streakOne') : t('studies.streak', { count: streakDays })}
        </AppText>
      ) : null}
      {suggestionId ? (
        <Card>
          <AppText variant="label">{t('studies.suggestion')}</AppText>
          <AppText variant="heading">{suggestionTitle}</AppText>
          <Button
            label={t('studies.start')}
            onPress={() =>
              router.replace({ pathname: '/series/[id]', params: { id: suggestionId } })
            }
          />
        </Card>
      ) : null}
      {/* Visitors who finish a study can find a church and ask it to reach out. */}
      {!user.churchId && user.track === 'exploring' ? (
        <Card>
          <AppText>{t('church.noChurchBody')}</AppText>
          <Button label={t('church.searchLink')} onPress={() => router.push('/church/search')} />
        </Card>
      ) : null}
      <Button
        label={t('studies.backToStudies')}
        variant="secondary"
        onPress={() => router.dismissTo('/studies')}
      />
    </Screen>
  );
}
