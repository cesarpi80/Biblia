import type { ExpoConfig } from 'expo/config';

/**
 * Expo app config. The API address comes from EXPO_PUBLIC_API_URL: the root
 * .env during development, the EAS environment variables for builds
 * (README, "Piloto").
 */

// Paste the id printed by `eas init` (it is not a secret). Push notifications
// stay off without it (src/lib/push.ts).
const EAS_PROJECT_ID = 'ab25c7af-b5db-4fdd-b426-207bf9ddab41';

// Provisional name until Cesar defines the final one (CLAUDE.md, top).
const APP_NAME = 'Biblia Pinol';
// Expo evaluates this file in Node; these are the only variables it reads.
declare const process: { env: Record<string, string | undefined> };

const TEAL = '#1F6F78';
const BACKGROUND = '#F4F7F6';

const buildProfile = process.env.EAS_BUILD_PROFILE;
const apiUrl = process.env.EXPO_PUBLIC_API_URL;
// A build that reaches testers must talk to the real server over HTTPS.
if (buildProfile && !apiUrl?.startsWith('https://')) {
  throw new Error(
    `EXPO_PUBLIC_API_URL must be an https address for the "${buildProfile}" build. ` +
      'Set it with `eas env:create` (README, "Piloto").',
  );
}

const config: ExpoConfig = {
  name: APP_NAME,
  owner: 'csaenz101',
  slug: 'biblia',
  scheme: 'bibleapp',
  version: '0.1.0',
  orientation: 'default',
  userInterfaceStyle: 'light',
  icon: './assets/icon.png',
  ios: {
    supportsTablet: true,
    requireFullScreen: false,
    bundleIdentifier: 'com.pinolsoftware.bibleapp',
    // Only standard HTTPS: no export compliance paperwork for TestFlight.
    config: { usesNonExemptEncryption: false },
  },
  android: {
    package: 'com.pinolsoftware.bibleapp',
    adaptiveIcon: { foregroundImage: './assets/adaptive-icon.png', backgroundColor: TEAL },
    // Firebase file for Android push, uploaded as an EAS file variable.
    ...(process.env.GOOGLE_SERVICES_JSON
      ? { googleServicesFile: process.env.GOOGLE_SERVICES_JSON }
      : {}),
  },
  plugins: [
    'expo-router',
    'expo-secure-store',
    'expo-localization',
    'expo-font',
    [
      'expo-splash-screen',
      { image: './assets/splash-icon.png', imageWidth: 160, backgroundColor: BACKGROUND },
    ],
    ['expo-notifications', { icon: './assets/notification-icon.png', color: TEAL }],
    [
      'expo-calendar',
      {
        calendarPermission:
          "La app agrega los eventos de tu iglesia a tu calendario. / The app adds your church's events to your calendar.",
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
  },
  ...(EAS_PROJECT_ID ? { extra: { eas: { projectId: EAS_PROJECT_ID } } } : {}),
};

export default config;
