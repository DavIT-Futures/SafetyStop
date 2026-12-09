import * as Application from 'expo-application';
import { File, Paths } from 'expo-file-system';
import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import * as Updates from 'expo-updates';
import { useState } from 'react';
import { Alert, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';

import { forgetPairing } from '@/ble/download';
import { versionLabel } from '@/components/UpdateBanner';
import { BrandBlock } from '@/components/brand/BrandTitle';
import { Row, SectionTitle, Segmented } from '@/components/ui';
import { COMPUTER_COUNT } from '@/data/computers';
import { catalogInfo } from '@/data/catalog';
import { deviceLabel, exportAll, listDevices, updateDevice } from '@/db/database';
import { useQuery } from '@/db/store';
import { diag } from '@/diagnostics';
import { formatTimestamp } from '@/dive/summary';
import { colors, space, saveThemeMode, ThemeMode, themeMode } from '@/theme';
import { APK_URL, APP_VERSION } from '@/version';

import { Lang, lang, saveLang, tr } from '@/i18n';

/** Colours and language are read at start-up, so a change restarts the app. */
function restart(message: string) {
  Updates.reloadAsync().catch(() => Alert.alert(tr('Ustawienia'), message));
}

export default function MoreScreen() {
  const devices = useQuery(listDevices);
  const [checking, setChecking] = useState(false);

  const checkUpdates = async () => {
    if (!Updates.isEnabled) {
      Alert.alert(tr('Aktualizacje'), tr('Aktualizacje nie działają w wersji deweloperskiej.'));
      return;
    }
    setChecking(true);
    try {
      const result = await Updates.checkForUpdateAsync();
      if (result.isAvailable) {
        await Updates.fetchUpdateAsync();
        Alert.alert(tr('Nowa wersja pobrana'), tr('Uruchomić aplikację ponownie, żeby ją włączyć?'), [
          { text: tr('Później'), style: 'cancel' },
          { text: tr('Uruchom ponownie'), onPress: () => Updates.reloadAsync().catch(() => {}) },
        ]);
      } else {
        Alert.alert(tr('Aktualizacje'), tr('Masz najnowszą wersję.'));
      }
    } catch (e) {
      diag('UPDATE', `Manual check failed: ${(e as Error).message}`);
      Alert.alert(tr('Aktualizacje'), tr('Nie udało się sprawdzić: {message}', { message: (e as Error).message }));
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
      await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: tr('Eksport logbooka') });
    } catch (e) {
      Alert.alert(tr('Eksport'), tr('Nie udało się: {message}', { message: (e as Error).message }));
    }
  };

  const deviceActions = (id: number, bleName: string, title: string, imported: boolean) =>
    Alert.alert(title, imported ? tr('Nurkowania z plików DiverLog+') : bleName, [
      { text: tr('Zmień nazwę'), onPress: () => router.push({ pathname: '/device-name', params: { id: String(id) } }) },
      ...(imported
        ? []
        : [
      {
        text: tr('Następnym razem zgraj wszystko'),
        onPress: () => updateDevice(id, { fingerprint: null }),
      },
      {
        text: tr('Zapomnij parowanie (PIN)'),
        style: 'destructive' as const,
        onPress: async () => {
          await forgetPairing(bleName);
          Alert.alert(tr('Gotowe'), tr('Przy następnym połączeniu komputer poprosi o PIN.'));
        },
      },
          ]),
      // Android shows at most three buttons: tapping outside cancels.
    ], { cancelable: true });

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <SectionTitle>{tr('Ustawienia')}</SectionTitle>
      <View style={styles.settings}>
        <Text style={styles.settingLabel}>{tr('Język')} · Language</Text>
        <Segmented<Lang>
          value={lang}
          onChange={(v) => {
            saveLang(v);
            restart(v === 'en' ? 'Close and reopen the app to switch the language.' : 'Zamknij i otwórz aplikację, żeby zmienić język.');
          }}
          options={[
            { value: 'pl', label: 'Polski' },
            { value: 'en', label: 'English' },
          ]}
        />
        <Text style={[styles.settingLabel, { marginTop: space.m }]}>{tr('Wygląd')}</Text>
        <Segmented<ThemeMode>
          value={themeMode}
          onChange={(m) => {
            saveThemeMode(m);
            restart(tr('Zamknij i otwórz aplikację, żeby zobaczyć nowe kolory.'));
          }}
          options={[
            { value: 'light', label: tr('Jasny'), icon: 'sunny-outline' },
            { value: 'dark', label: tr('Ciemny'), icon: 'moon-outline' },
            { value: 'system', label: tr('Auto'), icon: 'phone-portrait-outline' },
          ]}
        />
      </View>

      <SectionTitle>{tr('Komputery nurkowe')}</SectionTitle>
      <View style={styles.group}>
        {(devices.data ?? []).length === 0 ? <Row icon="watch-outline" label={tr('Brak — zgraj nurkowania w zakładce Zgraj')} /> : null}
        {(devices.data ?? []).map((d) => (
          <Row
            key={d.id}
            icon="watch-outline"
            label={deviceLabel(d)}
            value={d.imported ? tr('z DiverLog+') : d.lastSync ? formatTimestamp(d.lastSync) : d.bleName}
            onPress={() => deviceActions(d.id, d.bleName, deviceLabel(d), d.imported)}
          />
        ))}
      </View>

      <SectionTitle>{tr('Dane')}</SectionTitle>
      <View style={styles.group}>
        <Row icon="stats-chart-outline" label={tr('Statystyki')} onPress={() => router.push('/stats')} />
        <Row icon="navigate-outline" label={tr('Import GPS i miejsc')} onPress={() => router.push('/import')} />
        <Row icon="earth-outline" label={tr('Mój świat')} onPress={() => router.push('/world')} />
        <Row icon="document-text-outline" label={tr('Logbook w PDF')} onPress={() => router.push('/logbook-pdf')} />
        <Row icon="people-outline" label={tr('Grupy znajomych')} onPress={() => router.push('/groups')} />
        <Row icon="cloud-outline" label={tr('Konto i chmura')} onPress={() => router.push('/cloud')} />
        <Row icon="shield-checkmark-outline" label={tr('Kopie zapasowe')} onPress={() => router.push('/backups')} />
        <Row icon="share-outline" label={tr('Eksportuj logbook (JSON)')} onPress={exportLogbook} />
      </View>

      <SectionTitle>{tr('Pomoc')}</SectionTitle>
      <View style={styles.group}>
        <Row icon="pulse-outline" label={tr('Diagnostyka')} onPress={() => router.push('/diagnostics')} />
        <Row icon="cloud-download-outline" label={checking ? tr('Sprawdzam…') : tr('Sprawdź aktualizacje')} onPress={checkUpdates} />
      </View>

      <SectionTitle>{tr('O aplikacji')}</SectionTitle>
      <View style={styles.settings}>
        <BrandBlock />
      </View>
      <View style={styles.group}>
        <Row icon="information-circle-outline" label={tr('Wersja')} value={tr('{APP_VERSION} (APK {v}, build {v2})', { APP_VERSION, v: Application.nativeApplicationVersion ?? '?', v2: Application.nativeBuildVersion ?? '?' })} />
        <Row icon="sparkles-outline" label={tr('Co nowego')} onPress={() => router.push('/changelog')} />
        <Row icon="watch-outline" label={tr('Obsługiwane komputery')} value={String(COMPUTER_COUNT)} onPress={() => router.push('/computers')} />
        <Row icon="download-outline" label={tr('Pobierz najnowszy APK')} onPress={() => Linking.openURL(APK_URL)} />
        <Row icon="globe-outline" label={tr('Strona projektu')} onPress={() => Linking.openURL('https://davit-futures.github.io/SafetyStop/')} />
        <Row icon="git-branch-outline" label={tr('Kod')} value={versionLabel()} />
        <Row icon="radio-outline" label={tr('Kanał aktualizacji')} value={Updates.channel ?? '–'} />
        <Row icon="globe-outline" label={tr('Baza miejsc świata')} value={tr('{count} miejsc, {generated}', { count: catalogInfo().count, generated: catalogInfo().generated })} />
      </View>

      <Text style={styles.footer}>{tr('SafetyStop · logbook nurkowy\nKomunikacja z komputerami nurkowymi: libdivecomputer (LGPL-2.1)\nMiejsca nurkowe: © OpenStreetMap contributors (ODbL), kraje: Natural Earth\nMapa: Leaflet, kafelki © OpenStreetMap contributors, zdjęcia satelitarne © Esri')}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.l, paddingBottom: 48 },
  group: { borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: colors.border },
  settings: { backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: space.l },
  settingLabel: { color: colors.muted, fontSize: 13, fontWeight: '600', marginBottom: space.s },
  footer: { color: colors.muted, fontSize: 12, textAlign: 'center', marginTop: space.xl, lineHeight: 18 },
});
