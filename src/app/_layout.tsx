import * as SplashScreen from 'expo-splash-screen';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { dailyCloudBackup } from '@/cloud/cloud';
import { syncCommunity } from '@/cloud/community';
import { dailyDriveBackup, googleAvailable } from '@/cloud/google';
import { AppTabBar } from '@/components/AppTabBar';
import { BrandTitle } from '@/components/brand/BrandTitle';
import { HeaderHelp } from '@/components/HelpIcon';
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
  // Android edge-to-edge: every stack screen has the bottom menu (AppTabBar) under it, which keeps it above the
  // system navigation bar (3 buttons or gesture pill). The tab group has its own tab bar; the login screen has no menu.
  const insets = useSafeAreaInsets();
  useEffect(() => {
    // Only the database is needed to show the app. Daily backups (a VACUUM copy, Google sign-in and a
    // Drive upload over a slow connection) used to keep the splash screen up for many seconds.
    const t0 = Date.now();
    let later: ReturnType<typeof setTimeout> | undefined;
    getDb()
      .catch((e: Error) => diag('E', `Database: ${e.message}`))
      .finally(() => {
        SplashScreen.hideAsync().catch(() => {});
        diag('APP', `Database ready in ${Date.now() - t0} ms`);
        later = setTimeout(() => {
          dailyBackup()
            .then(() => purgeTrash())
            .then(() => (googleAvailable() ? dailyDriveBackup() : dailyCloudBackup()))
            .catch((e: Error) => diag('E', `Daily backup: ${e.message}`))
            .finally(() => syncCommunity());
        }, 4000);
      });
    return () => clearTimeout(later);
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
          headerTitle: (props) => <BrandTitle title={props.children} />,
        }}
        screenLayout={({ route, children }) =>
          route.name === '(tabs)' || route.name === 'auth' ? (
            children
          ) : (
            <View style={{ flex: 1 }}>
              <View style={{ flex: 1 }}>{children}</View>
              <AppTabBar route={route.name} />
            </View>
          )
        }
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="dive/[id]" options={{ title: tr('Nurkowanie') }} />
        <Stack.Screen name="profile" options={{ title: tr('Analiza profilu') }} />
        <Stack.Screen name="site-picker" options={{ headerRight: () => <HeaderHelp topic="gps" />, title: tr('Wybierz miejsce') }} />
        <Stack.Screen name="site-edit" options={{ headerRight: () => <HeaderHelp topic="sites" />, title: tr('Miejsce nurkowe'), presentation: 'modal' }} />
        <Stack.Screen name="diagnostics" options={{ headerRight: () => <HeaderHelp topic="faq" />, title: tr('Diagnostyka') }} />
        <Stack.Screen name="map-pick" options={{ headerRight: () => <HeaderHelp topic="gps" />, title: tr('Wskaż na mapie') }} />
        <Stack.Screen name="stats" options={{ headerRight: () => <HeaderHelp topic="world" />, title: tr('Statystyki') }} />
        <Stack.Screen name="changelog" options={{ headerRight: () => <HeaderHelp topic="updates" />, title: tr('Co nowego') }} />
        <Stack.Screen name="computers" options={{ headerRight: () => <HeaderHelp topic="sync" />, title: tr('Obsługiwane komputery') }} />
        <Stack.Screen name="import" options={{ headerRight: () => <HeaderHelp topic="import" />, title: tr('Import nurkowań') }} />
        <Stack.Screen name="backups" options={{ headerRight: () => <HeaderHelp topic="backups" />, title: tr('Kopie zapasowe') }} />
        <Stack.Screen name="divecloud" options={{ headerRight: () => <HeaderHelp topic="import" />, title: tr('DiverLog+ z DiveCloud') }} />
        <Stack.Screen name="duplicates" options={{ headerRight: () => <HeaderHelp topic="duplicates" />, title: tr('Potencjalne duplikaty') }} />
        <Stack.Screen name="trash" options={{ headerRight: () => <HeaderHelp topic="trash" />, title: tr('Kosz') }} />
        <Stack.Screen name="device-name" options={{ headerRight: () => <HeaderHelp topic="settings" />, title: tr('Nazwa komputera'), presentation: 'modal' }} />
        <Stack.Screen name="cloud" options={{ headerRight: () => <HeaderHelp topic="backups" />, title: tr('Konto i chmura') }} />
        <Stack.Screen name="moderation" options={{ headerRight: () => <HeaderHelp topic="community" />, title: tr('Moderacja miejsc') }} />
        <Stack.Screen name="auth" options={{ title: tr('Logowanie'), headerShown: false, contentStyle: { backgroundColor: colors.background, paddingBottom: insets.bottom } }} />
        <Stack.Screen name="world" options={{ headerRight: () => <HeaderHelp topic="world" />, title: tr('Mój świat') }} />
        <Stack.Screen name="dive-map" options={{ title: tr('Mapa nurkowań') }} />
        <Stack.Screen name="dive-card" options={{ headerRight: () => <HeaderHelp topic="card" />, title: tr('Karta nurkowania') }} />
        <Stack.Screen name="logbook-pdf" options={{ headerRight: () => <HeaderHelp topic="card" />, title: tr('Logbook w PDF') }} />
        <Stack.Screen name="groups" options={{ headerRight: () => <HeaderHelp topic="groups" />, title: tr('Grupy znajomych') }} />
        <Stack.Screen name="group/[id]" options={{ headerRight: () => <HeaderHelp topic="groups" />, title: tr('Grupa') }} />
        <Stack.Screen name="group-share" options={{ headerRight: () => <HeaderHelp topic="groups" />, title: tr('Udostępnij miejsca'), presentation: 'modal' }} />
        <Stack.Screen name="settings" options={{ headerRight: () => <HeaderHelp topic="settings" />, title: tr('Ustawienia') }} />
        <Stack.Screen name="about" options={{ headerRight: () => <HeaderHelp topic="updates" />, title: tr('O aplikacji') }} />
        <Stack.Screen name="help" options={{ title: tr('Pomoc') }} />
        <Stack.Screen name="join" options={{ headerRight: () => <HeaderHelp topic="groups" />, title: tr('Dołącz do grupy') }} />
      </Stack>
      <LiveUpdateBanner />
    </>
  );
}
