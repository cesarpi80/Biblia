import {
  type Locale,
  meResponseSchema,
  myStudiesResponseSchema,
  TRACKS,
  type UpdateMeInput,
} from '@bibleapp/shared';
import { colors, sizes, spacing } from '@bibleapp/ui-tokens';
import { router } from 'expo-router';
import { MessageSquare } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { ListRow } from '@/components/church/ListRow';
import { LanguageToggle } from '@/components/LanguageToggle';
import { LegalLinks } from '@/components/LegalLinks';
import { Pill } from '@/components/Pill';
import { Screen } from '@/components/Screen';
import type { ClientError } from '@/lib/api';
import { APP_VERSION, feedbackUrl, useAppInfo } from '@/lib/app-info';
import { useAuth, useCurrentUser } from '@/lib/auth';
import { scheduleDailyReminder } from '@/lib/reminders';
import { trackColors } from '@/lib/theme';
import { MY_STUDIES_PATH } from '@/lib/offline-sync';
import { useApiData } from '@/lib/use-api-data';

const REMINDER_TIMES = ['06:00', '07:00', '08:00', '12:00', '18:00', '20:00', '21:00'] as const;

export default function ProfileScreen() {
  const { t } = useTranslation();
  const { signOut, api, updateUser } = useAuth();
  const user = useCurrentUser();
  const mine = useApiData(MY_STUDIES_PATH, myStudiesResponseSchema, { offline: true });
  const appInfo = useAppInfo();
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<ClientError | null>(null);
  const [reminderDenied, setReminderDenied] = useState(false);

  async function save(change: UpdateMeInput): Promise<boolean> {
    setError(null);
    const result = await api('/me', { method: 'PATCH', body: change, schema: meResponseSchema });
    if (result.ok) updateUser(result.data.user);
    else setError(result.error);
    return result.ok;
  }

  async function setReminder(time: string | null) {
    if (!(await save({ reminderTime: time }))) return;
    const outcome = await scheduleDailyReminder(time, { askPermission: true });
    setReminderDenied(outcome === 'denied');
  }

  async function handleSignOut() {
    setSigningOut(true);
    await scheduleDailyReminder(null, { askPermission: false });
    await signOut();
  }

  const streak = mine.data?.streak;

  return (
    <Screen>
      <AppText variant="title">{user.displayName}</AppText>
      <Card>
        <AppText variant="label">{t('profile.email')}</AppText>
        <AppText>{user.email}</AppText>
        <AppText variant="label">{t('profile.role')}</AppText>
        <AppText>{t(`profile.roles.${user.role}`)}</AppText>
        {streak ? (
          <>
            <AppText variant="label">{t('profile.streak')}</AppText>
            <AppText>
              {streak.current === 1
                ? t('studies.streakOne')
                : t('studies.streak', { count: streak.current })}
              {' · '}
              {t('studies.longestStreak', { count: streak.longest })}
            </AppText>
          </>
        ) : null}
      </Card>

      <View style={{ gap: spacing(2) }}>
        <AppText variant="label">{t('profile.track')}</AppText>
        {TRACKS.map((track) => (
          <Pill
            key={track}
            label={`${t(`tracks.${track}`)} · ${t(`tracks.${track}Hint`)}`}
            selected={user.track === track}
            accent={trackColors(track)}
            onPress={() => void save({ track })}
          />
        ))}
      </View>

      <View style={{ gap: spacing(2) }}>
        <AppText variant="label">{t('profile.reminder')}</AppText>
        <AppText variant="secondary">
          {user.reminderTime
            ? t('profile.reminderOn', { time: user.reminderTime })
            : t('profile.reminderOff')}
        </AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing(2) }}>
          {REMINDER_TIMES.map((time) => (
            <Pill
              key={time}
              label={time}
              selected={user.reminderTime === time}
              onPress={() => void setReminder(time)}
            />
          ))}
          <Pill
            label={t('profile.turnOff')}
            selected={user.reminderTime === null}
            onPress={() => void setReminder(null)}
          />
        </View>
        {reminderDenied ? (
          <AppText variant="secondary">{t('profile.reminderPermission')}</AppText>
        ) : null}
      </View>

      <View style={{ gap: spacing(2) }}>
        <AppText variant="label">{t('common.language')}</AppText>
        <LanguageToggle onSelect={(locale: Locale) => void save({ locale })} />
      </View>

      <View style={{ gap: spacing(2) }}>
        <AppText variant="label">{t('legal.title')}</AppText>
        {appInfo?.feedbackEmail ? (
          <ListRow
            icon={MessageSquare}
            label={t('legal.feedback')}
            hint={t('legal.feedbackHint')}
            onPress={() =>
              void Linking.openURL(
                feedbackUrl(
                  appInfo.feedbackEmail ?? '',
                  t('legal.feedbackSubject', { app: t('common.appName') }),
                  t('legal.feedbackBody'),
                ),
              )
            }
          />
        ) : null}
        <LegalLinks info={appInfo} />
        <AppText variant="secondary">{t('legal.version', { version: APP_VERSION })}</AppText>
      </View>

      {error ? (
        <AppText variant="error" accessibilityRole="alert">
          {t(error.code)}
        </AppText>
      ) : null}
      <Button
        label={t('auth.logout')}
        variant="secondary"
        onPress={() => void handleSignOut()}
        loading={signingOut}
      />
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/delete-account')}
        style={{ minHeight: sizes.minTouchTarget, justifyContent: 'center', alignSelf: 'center' }}
      >
        <AppText variant="label" style={{ color: colors.danger }}>
          {t('profile.deleteAccount')}
        </AppText>
      </Pressable>
    </Screen>
  );
}
