import * as SplashScreen from 'expo-splash-screen';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { dailyCloudBackup } from '@/cloud/cloud';
import { syncCommunity } from '@/cloud/community';
import { dailyDriveBackup, googleAvailable } from '@/cloud/google';
import { BrandTitle } from '@/components/brand/BrandTitle';
import { LiveUpdateBanner } from '@/components/LiveUpdateBanner';
import { versionLabel } from '@/components/UpdateBanner';
import { getDb, dailyBackup, purgeTrash } from '@/db/database';
import { diag, startDiagnostics } from '@/diagnostics';
import { colors, scheme } from '@/theme';
import { APP_VERSION } from '@/version';

import { tr } from '@/i18n';

startDiagnostics();
diag('APP', `SafetyStop ${APP_VERSION} · ${versionLabel()}`);
SplashScreen.preventAutoHideAsync().catch(() => {});
SplashScreen.setOptions({ duration: 300, fade: true });

export default function RootLayout() {
  // Android edge-to-edge: keep every stack screen above the system navigation bar (3 buttons or gesture pill).
  // The tab group handles it itself (tab bar), so it opts out below.
  const insets = useSafeAreaInsets();
  useEffect(() => {
    getDb()
      .then(() => dailyBackup())
      .then(() => purgeTrash())
      .then(() => (googleAvailable() ? dailyDriveBackup() : dailyCloudBackup()))
      .catch((e: Error) => diag('E', `Database: ${e.message}`))
      .finally(() => {
        SplashScreen.hideAsync().catch(() => {});
        syncCommunity();
      });
  }, []);

  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.background, paddingBottom: insets.bottom },
          headerTitle: (props) => <BrandTitle title={props.children} />,
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />
        <Stack.Screen name="dive/[id]" options={{ title: tr('Nurkowanie') }} />
        <Stack.Screen name="profile" options={{ title: tr('Analiza profilu') }} />
        <Stack.Screen name="site-picker" options={{ title: tr('Wybierz miejsce'), presentation: 'modal' }} />
        <Stack.Screen name="site-edit" options={{ title: tr('Miejsce nurkowe'), presentation: 'modal' }} />
        <Stack.Screen name="diagnostics" options={{ title: tr('Diagnostyka') }} />
        <Stack.Screen name="map-pick" options={{ title: tr('Wskaż na mapie') }} />
        <Stack.Screen name="stats" options={{ title: tr('Statystyki') }} />
        <Stack.Screen name="changelog" options={{ title: tr('Co nowego') }} />
        <Stack.Screen name="computers" options={{ title: tr('Obsługiwane komputery') }} />
        <Stack.Screen name="import" options={{ title: tr('GPS i miejsca: import') }} />
        <Stack.Screen name="backups" options={{ title: tr('Kopie zapasowe') }} />
        <Stack.Screen name="divecloud" options={{ title: tr('DiverLog+ z DiveCloud') }} />
        <Stack.Screen name="duplicates" options={{ title: tr('Potencjalne duplikaty') }} />
        <Stack.Screen name="trash" options={{ title: tr('Kosz') }} />
        <Stack.Screen name="device-name" options={{ title: tr('Nazwa komputera'), presentation: 'modal' }} />
        <Stack.Screen name="cloud" options={{ title: tr('Konto i chmura') }} />
        <Stack.Screen name="moderation" options={{ title: tr('Moderacja miejsc') }} />
        <Stack.Screen name="auth" options={{ title: tr('Logowanie'), headerShown: false }} />
        <Stack.Screen name="world" options={{ title: tr('Mój świat') }} />
        <Stack.Screen name="dive-map" options={{ title: tr('Mapa nurkowań') }} />
        <Stack.Screen name="dive-card" options={{ title: tr('Karta nurkowania') }} />
        <Stack.Screen name="logbook-pdf" options={{ title: tr('Logbook w PDF') }} />
        <Stack.Screen name="groups" options={{ title: tr('Grupy znajomych') }} />
        <Stack.Screen name="group/[id]" options={{ title: tr('Grupa') }} />
        <Stack.Screen name="group-share" options={{ title: tr('Udostępnij miejsca'), presentation: 'modal' }} />
        <Stack.Screen name="settings" options={{ title: tr('Ustawienia') }} />
        <Stack.Screen name="about" options={{ title: tr('Pomoc i informacje') }} />
        <Stack.Screen name="join" options={{ title: tr('Dołącz do grupy') }} />
      </Stack>
      <LiveUpdateBanner />
    </>
  );
}
