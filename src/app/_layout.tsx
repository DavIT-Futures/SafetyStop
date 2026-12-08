import * as SplashScreen from 'expo-splash-screen';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { dailyCloudBackup } from '@/cloud/cloud';
import { dailyDriveBackup, googleAvailable } from '@/cloud/google';
import { LiveUpdateBanner } from '@/components/LiveUpdateBanner';
import { versionLabel } from '@/components/UpdateBanner';
import { getDb, dailyBackup } from '@/db/database';
import { diag, startDiagnostics } from '@/diagnostics';
import { colors, scheme } from '@/theme';
import { APP_VERSION } from '@/version';

startDiagnostics();
diag('APP', `SafetyStop ${APP_VERSION} · ${versionLabel()}`);
SplashScreen.preventAutoHideAsync().catch(() => {});
SplashScreen.setOptions({ duration: 300, fade: true });

export default function RootLayout() {
  useEffect(() => {
    getDb()
      .then(() => dailyBackup())
      .then(() => (googleAvailable() ? dailyDriveBackup() : dailyCloudBackup()))
      .catch((e: Error) => diag('E', `Database: ${e.message}`))
      .finally(() => SplashScreen.hideAsync().catch(() => {}));
  }, []);

  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="dive/[id]" options={{ title: 'Nurkowanie' }} />
        <Stack.Screen name="site-picker" options={{ title: 'Wybierz miejsce', presentation: 'modal' }} />
        <Stack.Screen name="site-edit" options={{ title: 'Miejsce nurkowe', presentation: 'modal' }} />
        <Stack.Screen name="diagnostics" options={{ title: 'Diagnostyka' }} />
        <Stack.Screen name="map-pick" options={{ title: 'Wskaż na mapie' }} />
        <Stack.Screen name="stats" options={{ title: 'Statystyki' }} />
        <Stack.Screen name="changelog" options={{ title: 'Co nowego' }} />
        <Stack.Screen name="computers" options={{ title: 'Obsługiwane komputery' }} />
        <Stack.Screen name="import" options={{ title: 'GPS i miejsca: import' }} />
        <Stack.Screen name="backups" options={{ title: 'Kopie zapasowe' }} />
        <Stack.Screen name="divecloud" options={{ title: 'DiverLog+ z DiveCloud' }} />
        <Stack.Screen name="duplicates" options={{ title: 'Potencjalne duplikaty' }} />
        <Stack.Screen name="device-name" options={{ title: 'Nazwa komputera', presentation: 'modal' }} />
        <Stack.Screen name="cloud" options={{ title: 'Konto i chmura' }} />
        <Stack.Screen name="auth" options={{ title: 'Logowanie', headerShown: false }} />
      </Stack>
      <LiveUpdateBanner />
    </>
  );
}
