import * as Updates from 'expo-updates';
import { router } from 'expo-router';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';

import { forgetPairing } from '@/ble/download';
import { communityErrorText, communityStats, isCommunityAdmin, shareAllMine, syncCommunity } from '@/cloud/community';
import { useEffect, useState } from 'react';
import { HelpIcon } from '@/components/HelpIcon';
import { Row, SectionTitle, Segmented } from '@/components/ui';
import { deviceLabel, listDevices, updateDevice } from '@/db/database';
import { useQuery } from '@/db/store';
import { formatTimestamp } from '@/dive/summary';
import { colors, space, saveThemeMode, ThemeMode, themeMode } from '@/theme';

import { Lang, lang, saveLang, tr } from '@/i18n';

/** Colours and language are read at start-up, so a change restarts the app. */
function restart(message: string) {
  Updates.reloadAsync().catch(() => Alert.alert(tr('Ustawienia'), message));
}

/** Language, theme and the paired dive computers. */
export default function SettingsScreen() {
  const devices = useQuery(listDevices);
  const community = useQuery(communityStats);
  const [admin, setAdmin] = useState(false);

  useEffect(() => {
    isCommunityAdmin().then(setAdmin);
  }, []);

  const shareAll = () => {
    const n = community.data?.undecided ?? 0;
    Alert.alert(
      tr('Pokazać wszystkim?'),
      tr('Twoje miejsca z GPS ({n}, bez tych z bazy i od znajomych) trafią do wspólnej bazy: nazwa, region i położenie. Notatki zostają u Ciebie. Możesz to wyłączyć w każdym miejscu.', { n }),
      [
        { text: tr('Anuluj'), style: 'cancel' },
        { text: tr('Pokaż'), onPress: () => shareAllMine() },
      ],
    );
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

      <SectionTitle right={<HelpIcon topic="settings" />}>{tr('Komputery nurkowe')}</SectionTitle>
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
      <Text style={styles.hint}>{tr('Dotknij komputera, żeby zmienić nazwę, zgrać wszystko od nowa albo zapomnieć parowanie.')}</Text>

      <SectionTitle right={<HelpIcon topic="community" />}>{tr('Miejsca od użytkowników')}</SectionTitle>
      <View style={styles.group}>
        <Row icon="people" label={tr('Moje pokazane wszystkim')} value={String(community.data?.shared ?? 0)} />
        <Row icon="cloud-download-outline" label={tr('Od innych na tym telefonie')} value={String(community.data?.known ?? 0)} onPress={() => syncCommunity({ force: true })} />
        {(community.data?.undecided ?? 0) > 0 ? (
          <Row icon="share-social-outline" label={tr('Pokaż wszystkim moje miejsca z GPS')} value={String(community.data?.undecided)} onPress={shareAll} />
        ) : null}
        {admin ? <Row icon="shield-checkmark-outline" label={tr('Moderacja miejsc')} onPress={() => router.push('/moderation')} /> : null}
      </View>
      {community.data?.error ? <Text style={[styles.hint, { color: colors.warning }]}>{communityErrorText(community.data.error)}</Text> : null}
      <Text style={styles.hint}>
        {tr('Miejsca dodane przez użytkowników mają ikonę ludzi i są wspólne dla wszystkich. Do wysyłania potrzebne jest logowanie Google. Złe miejsce przytrzymaj, żeby je zgłosić: po 3 zgłoszeniach znika.')}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.l, paddingBottom: 48 },
  group: { borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: colors.border },
  settings: { backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: space.l },
  settingLabel: { color: colors.muted, fontSize: 13, fontWeight: '600', marginBottom: space.s },
  hint: { color: colors.muted, fontSize: 12, marginTop: space.s, lineHeight: 17 },
});
