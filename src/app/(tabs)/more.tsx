import * as Application from 'expo-application';
import { File, Paths } from 'expo-file-system';
import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import * as Updates from 'expo-updates';
import { useState } from 'react';
import { Alert, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';

import { forgetPairing } from '@/ble/download';
import { versionLabel } from '@/components/UpdateBanner';
import { Row, SectionTitle } from '@/components/ui';
import { COMPUTER_COUNT } from '@/data/computers';
import { catalogInfo } from '@/data/catalog';
import { deviceLabel, exportAll, listDevices, updateDevice } from '@/db/database';
import { useQuery } from '@/db/store';
import { diag } from '@/diagnostics';
import { formatTimestamp } from '@/dive/summary';
import { colors, space, saveThemeMode, scheme, ThemeMode, themeMode } from '@/theme';
import { APK_URL, APP_VERSION } from '@/version';

const THEME_LABEL: Record<ThemeMode, string> = { light: 'Jasny', dark: 'Ciemny', system: 'Jak w telefonie' };

export default function MoreScreen() {
  const devices = useQuery(listDevices);
  const [checking, setChecking] = useState(false);

  const checkUpdates = async () => {
    if (!Updates.isEnabled) {
      Alert.alert('Aktualizacje', 'Aktualizacje nie działają w wersji deweloperskiej.');
      return;
    }
    setChecking(true);
    try {
      const result = await Updates.checkForUpdateAsync();
      if (result.isAvailable) {
        await Updates.fetchUpdateAsync();
        Alert.alert('Nowa wersja pobrana', 'Uruchomić aplikację ponownie, żeby ją włączyć?', [
          { text: 'Później', style: 'cancel' },
          { text: 'Uruchom ponownie', onPress: () => Updates.reloadAsync().catch(() => {}) },
        ]);
      } else {
        Alert.alert('Aktualizacje', 'Masz najnowszą wersję.');
      }
    } catch (e) {
      diag('UPDATE', `Manual check failed: ${(e as Error).message}`);
      Alert.alert('Aktualizacje', `Nie udało się sprawdzić: ${(e as Error).message}`);
    } finally {
      setChecking(false);
    }
  };

  const exportLogbook = async () => {
    try {
      const data = await exportAll();
      const file = new File(Paths.cache, `safetystop-logbook-${new Date().toISOString().slice(0, 10)}.json`);
      file.create({ overwrite: true });
      await file.write(JSON.stringify(data, null, 1));
      await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Eksport logbooka' });
    } catch (e) {
      Alert.alert('Eksport', `Nie udało się: ${(e as Error).message}`);
    }
  };

  const deviceActions = (id: number, bleName: string, title: string, imported: boolean) =>
    Alert.alert(title, imported ? 'Nurkowania z plików DiverLog+' : bleName, [
      { text: 'Zmień nazwę', onPress: () => router.push({ pathname: '/device-name', params: { id: String(id) } }) },
      ...(imported
        ? []
        : [
      {
        text: 'Następnym razem zgraj wszystko',
        onPress: () => updateDevice(id, { fingerprint: null }),
      },
      {
        text: 'Zapomnij parowanie (PIN)',
        style: 'destructive' as const,
        onPress: async () => {
          await forgetPairing(bleName);
          Alert.alert('Gotowe', 'Przy następnym połączeniu komputer poprosi o PIN.');
        },
      },
          ]),
      // Android shows at most three buttons: tapping outside cancels.
    ], { cancelable: true });

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <SectionTitle>Komputery nurkowe</SectionTitle>
      <View style={styles.group}>
        {(devices.data ?? []).length === 0 ? <Row icon="watch-outline" label="Brak — zgraj nurkowania w zakładce Zgraj" /> : null}
        {(devices.data ?? []).map((d) => (
          <Row
            key={d.id}
            icon="watch-outline"
            label={deviceLabel(d)}
            value={d.imported ? 'z DiverLog+' : d.lastSync ? formatTimestamp(d.lastSync) : d.bleName}
            onPress={() => deviceActions(d.id, d.bleName, deviceLabel(d), d.imported)}
          />
        ))}
      </View>

      <SectionTitle>Dane</SectionTitle>
      <View style={styles.group}>
        <Row icon="stats-chart-outline" label="Statystyki" onPress={() => router.push('/stats')} />
        <Row icon="navigate-outline" label="Import GPS i miejsc" onPress={() => router.push('/import')} />
        <Row icon="cloud-outline" label="Konto i chmura" onPress={() => router.push('/cloud')} />
        <Row icon="shield-checkmark-outline" label="Kopie zapasowe" onPress={() => router.push('/backups')} />
        <Row icon="share-outline" label="Eksportuj logbook (JSON)" onPress={exportLogbook} />
      </View>

      <SectionTitle>Pomoc</SectionTitle>
      <View style={styles.group}>
        <Row icon="pulse-outline" label="Diagnostyka" onPress={() => router.push('/diagnostics')} />
        <Row icon="cloud-download-outline" label={checking ? 'Sprawdzam…' : 'Sprawdź aktualizacje'} onPress={checkUpdates} />
      </View>

      <SectionTitle>O aplikacji</SectionTitle>
      <View style={styles.group}>
        <Row icon="information-circle-outline" label="Wersja" value={`${APP_VERSION} (APK ${Application.nativeApplicationVersion ?? '?'}, build ${Application.nativeBuildVersion ?? '?'})`} />
        <Row
          icon={scheme === 'dark' ? 'moon-outline' : 'sunny-outline'}
          label="Wygląd"
          value={THEME_LABEL[themeMode]}
          onPress={() =>
            Alert.alert('Wygląd', 'Aplikacja uruchomi się ponownie z nowymi kolorami.', [
              ...(['light', 'dark', 'system'] as ThemeMode[]).map((m) => ({
                text: `${THEME_LABEL[m]}${m === themeMode ? ' ✓' : ''}`,
                onPress: () => {
                  if (m === themeMode) return;
                  saveThemeMode(m);
                  Updates.reloadAsync().catch(() => Alert.alert('Wygląd', 'Zamknij i otwórz aplikację, żeby zobaczyć nowe kolory.'));
                },
              })),
            ], { cancelable: true })
          }
        />
        <Row icon="sparkles-outline" label="Co nowego" onPress={() => router.push('/changelog')} />
        <Row icon="watch-outline" label="Obsługiwane komputery" value={String(COMPUTER_COUNT)} onPress={() => router.push('/computers')} />
        <Row icon="download-outline" label="Pobierz najnowszy APK" onPress={() => Linking.openURL(APK_URL)} />
        <Row icon="globe-outline" label="Strona projektu" onPress={() => Linking.openURL('https://davit-futures.github.io/SafetyStop/')} />
        <Row icon="git-branch-outline" label="Kod" value={versionLabel()} />
        <Row icon="radio-outline" label="Kanał aktualizacji" value={Updates.channel ?? '–'} />
        <Row icon="globe-outline" label="Baza miejsc świata" value={`${catalogInfo().count} miejsc, ${catalogInfo().generated}`} />
      </View>

      <Text style={styles.footer}>
        SafetyStop · logbook nurkowy{'\n'}Komunikacja z komputerami nurkowymi: libdivecomputer (LGPL-2.1){'\n'}Miejsca nurkowe: © OpenStreetMap contributors (ODbL), kraje: Natural Earth{'\n'}Mapa: Leaflet, kafelki © OpenStreetMap contributors, zdjęcia satelitarne © Esri
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.l, paddingBottom: 48 },
  group: { borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: colors.border },
  footer: { color: colors.muted, fontSize: 12, textAlign: 'center', marginTop: space.xl, lineHeight: 18 },
});
