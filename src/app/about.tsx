import * as Application from 'expo-application';
import { router } from 'expo-router';
import * as Updates from 'expo-updates';
import { useState } from 'react';
import { Alert, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';

import { versionLabel } from '@/components/UpdateBanner';
import { MaldivesStory } from '@/components/MaldivesStory';
import { BrandBlock } from '@/components/brand/BrandTitle';
import { Row, SectionTitle } from '@/components/ui';
import { COMPUTER_COUNT } from '@/data/computers';
import { catalogInfo } from '@/data/catalog';
import { diag } from '@/diagnostics';
import { colors, space } from '@/theme';
import { APK_URL, APP_VERSION } from '@/version';

import { tr } from '@/i18n';

/** Updates, help and the technical details nobody needs every day. */
export default function AboutScreen() {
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

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.settings}>
        <BrandBlock />
      </View>
      <MaldivesStory />

      <SectionTitle>{tr('Aktualizacje')}</SectionTitle>
      <View style={styles.group}>
        <Row icon="sparkles-outline" label={tr('Co nowego')} onPress={() => router.push('/changelog')} />
        <Row icon="cloud-download-outline" label={checking ? tr('Sprawdzam…') : tr('Sprawdź aktualizacje')} onPress={checkUpdates} />
        <Row icon="download-outline" label={tr('Pobierz najnowszy APK')} onPress={() => Linking.openURL(APK_URL)} />
      </View>

      <SectionTitle>{tr('Pomoc')}</SectionTitle>
      <View style={styles.group}>
        <Row icon="help-buoy-outline" label={tr('Instrukcja i FAQ')} onPress={() => router.push('/help')} />
        <Row icon="pulse-outline" label={tr('Diagnostyka')} onPress={() => router.push('/diagnostics')} />
        <Row icon="watch-outline" label={tr('Obsługiwane komputery')} value={String(COMPUTER_COUNT)} onPress={() => router.push('/computers')} />
        <Row icon="globe-outline" label={tr('Strona projektu')} onPress={() => Linking.openURL('https://davit-futures.github.io/SafetyStop/')} />
      </View>

      <SectionTitle>{tr('Szczegóły techniczne')}</SectionTitle>
      <View style={styles.group}>
        <Row icon="information-circle-outline" label={tr('Wersja')} value={tr('{APP_VERSION} (APK {v}, build {v2})', { APP_VERSION, v: Application.nativeApplicationVersion ?? '?', v2: Application.nativeBuildVersion ?? '?' })} />
        <Row icon="git-branch-outline" label={tr('Kod')} value={versionLabel()} />
        <Row icon="radio-outline" label={tr('Kanał aktualizacji')} value={Updates.channel ?? '–'} />
        <Row icon="map-outline" label={tr('Baza miejsc świata')} value={tr('{count} miejsc, {generated}', { count: catalogInfo().count, generated: catalogInfo().generated })} />
      </View>

      <Text style={styles.footer}>{tr('SafetyStop · logbook nurkowy · powstał na Malediwach\nKomunikacja z komputerami nurkowymi: libdivecomputer (LGPL-2.1)\nMiejsca nurkowe: © OpenStreetMap contributors (ODbL), kraje: Natural Earth\nMapa: Leaflet, kafelki © OpenStreetMap contributors, zdjęcia satelitarne © Esri')}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.l, paddingBottom: 48 },
  group: { borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: colors.border },
  settings: { backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: space.l },
  footer: { color: colors.muted, fontSize: 12, textAlign: 'center', marginTop: space.xl, lineHeight: 18 },
});
