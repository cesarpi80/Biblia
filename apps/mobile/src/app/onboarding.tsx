import { meResponseSchema, type Track } from '@bibleapp/shared';
import { colors, spacing } from '@bibleapp/ui-tokens';
import { getCalendars } from 'expo-localization';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { LanguageToggle } from '@/components/LanguageToggle';
import { Pill } from '@/components/Pill';
import { Screen } from '@/components/Screen';
import type { ClientError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { currentLocale } from '@/lib/i18n';
import { trackColors } from '@/lib/theme';

const OPTIONS: { track: Track; labelKey: string }[] = [
  { track: 'exploring', labelKey: 'onboarding.faithExploring' },
  { track: 'growing', labelKey: 'onboarding.faithGrowing' },
];

/** First use: language, then one question that assigns the track (CLAUDE.md section 11). */
export default function OnboardingScreen() {
  const { t } = useTranslation();
  const { api, updateUser } = useAuth();
  const [track, setTrack] = useState<Track | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<ClientError | null>(null);

  async function save() {
    if (!track) return;
    setSaving(true);
    const timeZone = getCalendars()[0]?.timeZone ?? undefined;
    const result = await api('/me', {
      method: 'PATCH',
      body: { track, locale: currentLocale(), ...(timeZone ? { timeZone } : {}) },
      schema: meResponseSchema,
    });
    setSaving(false);
    if (result.ok) updateUser(result.data.user);
    else setError(result.error);
  }

  return (
    <Screen>
      <LanguageToggle />
      <AppText variant="title">{t('onboarding.faithQuestion')}</AppText>
      <View style={{ gap: spacing(3) }}>
        {OPTIONS.map((option) => (
          <Pill
            key={option.track}
            label={t(option.labelKey)}
            selected={track === option.track}
            accent={trackColors(option.track)}
            onPress={() => setTrack(option.track)}
          />
        ))}
      </View>
      <AppText variant="secondary">{t('onboarding.changeLater')}</AppText>
      {error ? (
        <AppText variant="error" accessibilityRole="alert">
          {t(error.code)}
        </AppText>
      ) : null}
      {track ? (
        <Button label={t('common.continue')} onPress={() => void save()} loading={saving} />
      ) : (
        <View style={{ height: 52, borderRadius: 26, backgroundColor: colors.border }} />
      )}
    </Screen>
  );
}
