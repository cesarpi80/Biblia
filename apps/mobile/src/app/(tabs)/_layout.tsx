import { meResponseSchema } from '@bibleapp/shared';
import { colors, fontSizes } from '@bibleapp/ui-tokens';
import { getCalendars } from 'expo-localization';
import { Tabs } from 'expo-router';
import { useEffect } from 'react';
import { BookOpen, Church, Sun, User } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useAuth, useCurrentUser } from '@/lib/auth';
import { useOfflineSync } from '@/lib/offline-sync';
import { registerForPush } from '@/lib/push';
import { scheduleDailyReminder } from '@/lib/reminders';
import { interFonts, useLayoutSize } from '@/lib/theme';

/**
 * Keeps the server's time zone in step with the device (day unlocks and streaks
 * use it), re-creates the local reminder on this device after sign-in and
 * registers it for church notifications.
 */
function useDeviceSync() {
  const { api, updateUser } = useAuth();
  const user = useCurrentUser();

  useEffect(() => {
    const timeZone = getCalendars()[0]?.timeZone;
    if (!timeZone || timeZone === user.timeZone) return;
    void api('/me', { method: 'PATCH', body: { timeZone }, schema: meResponseSchema }).then(
      (result) => {
        if (result.ok) updateUser(result.data.user);
      },
    );
  }, [api, updateUser, user.timeZone]);

  useEffect(() => {
    void scheduleDailyReminder(user.reminderTime, { askPermission: false });
  }, [user.reminderTime]);

  // Church members get push notifications; permission is asked when they join.
  useEffect(() => {
    if (user.churchId) void registerForPush(api, { askPermission: false });
  }, [api, user.churchId]);
}

/** Bottom tabs on phones; a side rail on tablets (width >= 600). */
export default function TabsLayout() {
  const { t } = useTranslation();
  const isTablet = useLayoutSize() !== 'phone';
  useDeviceSync();
  useOfflineSync();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarPosition: isTablet ? 'left' : 'bottom',
        tabBarVariant: isTablet ? 'material' : 'uikit',
        tabBarActiveTintColor: colors.community.main,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarStyle: { backgroundColor: colors.surface, borderColor: colors.border },
        tabBarLabelStyle: { fontFamily: interFonts.semibold, fontSize: fontSizes.xs },
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('nav.today'),
          tabBarIcon: ({ color, size }) => <Sun color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="studies"
        options={{
          title: t('nav.studies'),
          tabBarIcon: ({ color, size }) => <BookOpen color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="church"
        options={{
          title: t('nav.church'),
          tabBarIcon: ({ color, size }) => <Church color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t('nav.profile'),
          tabBarIcon: ({ color, size }) => <User color={color} size={size} />,
        }}
      />
    </Tabs>
  );
}
