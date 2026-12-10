import { router } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Row, SectionTitle } from '@/components/ui';
import { countTrash } from '@/db/database';
import { useQuery } from '@/db/store';
import { colors, space, themeMode } from '@/theme';
import { APP_VERSION } from '@/version';

import { lang, tr } from '@/i18n';

const THEME_LABEL = { light: tr('Jasny'), dark: tr('Ciemny'), system: tr('Auto') } as const;

/** Short hub: dive tools first, then account and backups, settings and help last. */
export default function MoreScreen() {
  const trash = useQuery(countTrash);
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <SectionTitle>{tr('Nurkowania')}</SectionTitle>
      <View style={styles.group}>
        <Row icon="download-outline" label={tr('Import nurkowań')} onPress={() => router.push('/import')} />
        <Row icon="stats-chart-outline" label={tr('Statystyki')} onPress={() => router.push('/stats')} />
        <Row icon="earth-outline" label={tr('Mój świat')} onPress={() => router.push('/world')} />
        <Row icon="document-text-outline" label={tr('Logbook w PDF')} onPress={() => router.push('/logbook-pdf')} />
        <Row icon="trash-outline" label={tr('Kosz')} value={trash.data ? String(trash.data) : null} onPress={() => router.push('/trash')} />
      </View>

      <SectionTitle>{tr('Znajomi i kopie')}</SectionTitle>
      <View style={styles.group}>
        <Row icon="people-outline" label={tr('Grupy znajomych')} onPress={() => router.push('/groups')} />
        <Row icon="cloud-outline" label={tr('Konto i chmura')} onPress={() => router.push('/cloud')} />
        <Row icon="shield-checkmark-outline" label={tr('Kopie zapasowe')} onPress={() => router.push('/backups')} />
      </View>

      <SectionTitle>{tr('Aplikacja')}</SectionTitle>
      <View style={styles.group}>
        <Row icon="settings-outline" label={tr('Ustawienia')} value={`${lang === 'en' ? 'English' : 'Polski'} · ${THEME_LABEL[themeMode] ?? ''}`} onPress={() => router.push('/settings')} />
        <Row icon="help-buoy-outline" label={tr('Pomoc')} value={tr('Instrukcja i FAQ')} onPress={() => router.push('/help')} />
        <Row icon="information-circle-outline" label={tr('O aplikacji')} value={`v${APP_VERSION}`} onPress={() => router.push('/about')} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.l, paddingBottom: 48 },
  group: { borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: colors.border },
});
