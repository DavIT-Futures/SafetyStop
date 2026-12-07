import * as Updates from 'expo-updates';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { diag } from '@/diagnostics';
import { colors } from '@/theme';

/**
 * The app checks for an over-the-air update at every start and downloads it in
 * the background. When it is ready, this banner offers a restart to apply it.
 */
export function UpdateBanner() {
  const { isUpdatePending, isUpdateAvailable, downloadError, checkError } = Updates.useUpdates();

  useEffect(() => {
    if (isUpdatePending) diag('UPDATE', 'New update downloaded');
    if (downloadError) diag('UPDATE', `Download failed: ${downloadError.message}`);
    if (checkError) diag('UPDATE', `Check failed: ${checkError.message}`);
  }, [isUpdatePending, downloadError, checkError]);

  if (!Updates.isEnabled || (!isUpdatePending && !isUpdateAvailable)) return null;

  return (
    <View style={styles.banner}>
      <Text style={styles.text}>{isUpdatePending ? 'Nowa wersja aplikacji jest gotowa' : 'Pobieram nową wersję…'}</Text>
      {isUpdatePending ? (
        <Pressable onPress={() => Updates.reloadAsync().catch(() => {})}>
          <Text style={styles.action}>Uruchom ponownie</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Short version label: build runtime + OTA update id. */
export function versionLabel(): string {
  if (!Updates.isEnabled) return 'dev';
  const runtime = Updates.runtimeVersion?.slice(0, 7) ?? '?';
  const update = Updates.isEmbeddedLaunch ? 'wbudowana' : (Updates.updateId?.slice(0, 8) ?? '?');
  return `build ${runtime} · wersja ${update}`;
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: colors.surface,
    borderColor: colors.accent,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  text: { color: colors.text, fontSize: 15, flexShrink: 1 },
  action: { color: colors.accent, fontSize: 15, fontWeight: '700', paddingLeft: 12 },
});
