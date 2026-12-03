import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { i18n } from './i18n';

const CHANNEL_ID = 'study-reminders';
/** Set once the app has asked for notification permission at launch. */
const ASKED_AT_LAUNCH_KEY = 'bibleapp.reminderPermissionAsked';

export type ReminderResult = 'scheduled' | 'off' | 'denied';

Notifications.setNotificationHandler({
  handleNotification: () =>
    Promise.resolve({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
});

/**
 * Daily reading reminder as a local notification at the user's time (08:00
 * unless they change it). Local scheduling needs no push token.
 */
export async function scheduleDailyReminder(
  time: string | null,
  { askPermission }: { askPermission: boolean },
): Promise<ReminderResult> {
  await Notifications.cancelAllScheduledNotificationsAsync();
  if (!time) return 'off';

  const [hour, minute] = time.split(':').map((part) => Number.parseInt(part, 10));
  if (hour === undefined || minute === undefined || Number.isNaN(hour) || Number.isNaN(minute)) {
    return 'off';
  }

  let permission = await Notifications.getPermissionsAsync();
  if (!permission.granted && askPermission && permission.canAskAgain) {
    permission = await Notifications.requestPermissionsAsync();
  }
  if (!permission.granted) return 'denied';

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: i18n.t('profile.reminder'),
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  await Notifications.scheduleNotificationAsync({
    content: { title: i18n.t('profile.reminderTitle'), body: i18n.t('profile.reminderBody') },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour,
      minute,
      channelId: CHANNEL_ID,
    },
  });
  return 'scheduled';
}

/**
 * Schedules the reminder when the app opens. Notification permission is asked
 * the first time only; later the person decides in the phone's settings.
 */
export async function scheduleReminderAtLaunch(time: string | null): Promise<ReminderResult> {
  const asked = (await SecureStore.getItemAsync(ASKED_AT_LAUNCH_KEY)) === '1';
  if (time && !asked) await SecureStore.setItemAsync(ASKED_AT_LAUNCH_KEY, '1');
  return scheduleDailyReminder(time, { askPermission: time !== null && !asked });
}
