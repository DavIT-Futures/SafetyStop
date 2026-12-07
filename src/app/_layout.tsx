import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { startDiagnostics } from '@/diagnostics';
import { colors } from '@/theme';

startDiagnostics();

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
