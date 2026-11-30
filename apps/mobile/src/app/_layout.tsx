import '@/lib/i18n';
import {
  Inter_400Regular,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from '@expo-google-fonts/inter';
import { SourceSerif4_400Regular } from '@expo-google-fonts/source-serif-4';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '@/lib/auth';

void SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const { state } = useAuth();
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_600SemiBold,
    Inter_700Bold,
    SourceSerif4_400Regular,
  });
  const ready = fontsLoaded && state.status !== 'loading';

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  return (
    <Stack screenOptions={{ headerShown: false }}>
      {/* First use: the faith question assigns the track before anything else. */}
      <Stack.Protected guard={state.status === 'signedIn' && state.user.track === null}>
        <Stack.Screen name="onboarding" />
      </Stack.Protected>
      <Stack.Protected guard={state.status === 'signedIn' && state.user.track !== null}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="topic/[slug]" />
        <Stack.Screen name="series/[id]/index" />
        <Stack.Screen name="series/[id]/day/[day]" />
        <Stack.Screen name="series/[id]/complete" options={{ gestureEnabled: false }} />
        <Stack.Screen name="join/[code]" />
        <Stack.Screen name="church/search" />
        <Stack.Screen name="church/contact" />
        <Stack.Screen name="church/announcements" />
        <Stack.Screen name="church/sermons" />
        <Stack.Screen name="church/sermon" />
        <Stack.Screen name="church/prayers" />
        <Stack.Screen name="church/new-prayer" />
        <Stack.Screen name="church/events" />
        <Stack.Screen name="church/report" />
        <Stack.Screen name="monthly-book/index" />
        <Stack.Screen name="monthly-book/day/[day]" />
        <Stack.Screen name="monthly-book/summary" />
        <Stack.Screen name="delete-account" />
      </Stack.Protected>
      <Stack.Protected guard={state.status === 'signedOut'}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style="dark" />
        <RootNavigator />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
