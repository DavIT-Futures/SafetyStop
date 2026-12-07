import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { versionLabel } from '@/components/UpdateBanner';
import { diag, startDiagnostics } from '@/diagnostics';
import { colors } from '@/theme';

startDiagnostics();
diag('APP', versionLabel());

export default function RootLayout() {
  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="index" options={{ title: 'SafetyStop' }} />
      </Stack>
    </>
  );
}
