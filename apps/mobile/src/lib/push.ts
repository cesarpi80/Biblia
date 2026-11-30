import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { ClientResult } from './api';

const PUSH_TOKEN_KEY = 'bibleapp.pushToken';
const CHANNEL_ID = 'church';

type Api = (
  path: string,
  options: { method: 'POST'; body: unknown },
) => Promise<ClientResult<unknown>>;

/** EAS project id; Expo push tokens cannot be created without it. */
function projectId(): string | undefined {
  const extra: unknown = Constants.expoConfig?.extra;
  const eas =
    typeof extra === 'object' && extra !== null
      ? (extra as { eas?: { projectId?: unknown } }).eas
      : undefined;
  return typeof eas?.projectId === 'string' ? eas.projectId : undefined;
}

/**
 * Registers this device for church notifications (announcements, event
 * reminders). Asks for permission only when `askPermission` is set, e.g. right
 * after joining a church. Without an EAS project id it does nothing.
 */
export async function registerForPush(api: Api, { askPermission }: { askPermission: boolean }) {
  const id = projectId();
  if (!id || Platform.OS === 'web') return;
  let permission = await Notifications.getPermissionsAsync();
  if (!permission.granted && askPermission && permission.canAskAgain) {
    permission = await Notifications.requestPermissionsAsync();
  }
  if (!permission.granted) return;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Church',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  try {
    const { data: expoToken } = await Notifications.getExpoPushTokenAsync({ projectId: id });
    const result = await api('/me/devices', {
      method: 'POST',
      body: { expoToken, platform: Platform.OS === 'ios' ? 'ios' : 'android' },
    });
    if (result.ok) await SecureStore.setItemAsync(PUSH_TOKEN_KEY, expoToken);
  } catch {
    // Simulators and devices without Play Services cannot get a push token.
  }
}

/** The token registered on this device, removed from the server on sign-out. */
export async function takeStoredPushToken(): Promise<string | null> {
  const token = await SecureStore.getItemAsync(PUSH_TOKEN_KEY);
  if (token) await SecureStore.deleteItemAsync(PUSH_TOKEN_KEY);
  return token;
}
