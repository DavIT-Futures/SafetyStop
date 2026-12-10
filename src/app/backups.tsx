import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as Updates from 'expo-updates';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { HelpIcon } from '@/components/HelpIcon';
import { Button, Card, SectionTitle } from '@/components/ui';
import { Backup, listBackups } from '@/db/backup';
import { backupNow, exportAll, restoreFromBackup } from '@/db/database';
import { formatDate, formatTime } from '@/dive/summary';
import { colors, space } from '@/theme';

import { tr } from '@/i18n';

const REASONS: Record<string, string> = {
  daily: tr('codzienna'),
  manual: tr('ręczna'),
  'before-delete': tr('przed usunięciem'),
  'before-merge': tr('przed połączeniem duplikatów'),
  'before-site-gps': tr('przed zapisem GPS miejsc'),
  'before-group': tr('przed miejscami od znajomych'),
  'before-resync': tr('przed ponownym pobraniem'),
  'before-restore': tr('przed przywróceniem'),
};
const reasonLabel = (r: string) =>
  REASONS[r] ?? (r.startsWith('before-v') ? tr('przed aktualizacją bazy') : r.startsWith('before-import') ? tr('przed importem') : r || tr('kopia'));

/** Automatic logbook snapshots: list, share off the phone, restore. */
export default function BackupsScreen() {
  const [list, setList] = useState<Backup[]>(() => listBackups());
  const [busy, setBusy] = useState(false);
  const refresh = () => setList(listBackups());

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

  const makeNow = async () => {
    setBusy(true);
    await backupNow('manual');
    refresh();
    setBusy(false);
  };

  const share = async (b: Backup) => {
    if (!(await Sharing.isAvailableAsync())) return;
    await Sharing.shareAsync(b.file.uri, { mimeType: 'application/octet-stream', dialogTitle: b.name });
  };

  const restore = (file: File, label: string) =>
    Alert.alert(
      tr('Przywrócić kopię?'),
      tr('Logbook wróci do stanu z {label}. Obecny stan zostanie najpierw zapisany jako kopia, więc da się to cofnąć.', { label }),
      [
        { text: tr('Anuluj'), style: 'cancel' },
        {
          text: tr('Przywróć'),
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            try {
              await restoreFromBackup(file);
              Alert.alert(tr('Przywrócono'), tr('Aplikacja uruchomi się ponownie.'), [{ text: 'OK', onPress: () => Updates.reloadAsync().catch(() => {}) }]);
            } catch (e) {
              Alert.alert(tr('Nie udało się'), (e as Error).message);
              setBusy(false);
            }
          },
        },
      ],
    );

  const restoreFromFile = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
    if (res.canceled || !res.assets?.[0]) return;
    const picked = new File(res.assets[0].uri);
    const copy = new File(Paths.cache, 'picked-backup.db');
    if (copy.exists) copy.delete();
    await picked.copy(copy);
    restore(copy, `pliku ${res.assets[0].name}`);
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Card style={{ gap: space.s }}>
        <Text style={styles.text}>{tr('Aplikacja sama robi kopię całego logbooka: codziennie, przed każdą aktualizacją bazy, przed importem i przed ponownym pobraniem nurkowań. Kopia obejmuje wszystko, co wpisałeś ręcznie: miejsca, GPS, notatki, wybrane godziny.')}</Text>
        <Text style={styles.hint}>{tr('Kopie są w pamięci aplikacji. Żeby przetrwały utratę lub zmianę telefonu, udostępnij co jakiś czas najnowszą na Dysk Google albo e-mailem.')}</Text>
        <Button title={tr('Zrób kopię teraz')} icon="save-outline" onPress={makeNow} loading={busy} />
      </Card>

      <SectionTitle right={<HelpIcon topic="backups" />}>{tr('Kopie ({length})', { length: list.length })}</SectionTitle>
      {list.map((b, i) => (
        <Card key={b.name} style={styles.row}>
          <Ionicons name={i === 0 ? 'shield-checkmark' : 'archive-outline'} size={20} color={i === 0 ? colors.accent : colors.muted} />
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>
              {formatDate(b.date)} {formatTime(b.date)}
            </Text>
            <Text style={styles.hint}>
              {reasonLabel(b.reason)} · {Math.max(1, Math.round(b.size / 1024))} KB
            </Text>
          </View>
          <Pressable onPress={() => share(b)} hitSlop={8} style={styles.icon}>
            <Ionicons name="share-outline" size={20} color={colors.text} />
          </Pressable>
          <Pressable onPress={() => restore(b.file, `${formatDate(b.date)} ${formatTime(b.date)}`)} hitSlop={8} style={styles.icon}>
            <Ionicons name="refresh" size={20} color={colors.warning} />
          </Pressable>
        </Card>
      ))}
      <Button title={tr('Przywróć z pliku…')} icon="folder-open-outline" variant="secondary" onPress={restoreFromFile} disabled={busy} />
      <Button title={tr('Eksportuj logbook (JSON)')} icon="share-outline" variant="secondary" onPress={exportLogbook} disabled={busy} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.l, paddingBottom: 48, gap: space.m },
  text: { color: colors.text, fontSize: 14, lineHeight: 20 },
  hint: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  title: { color: colors.text, fontSize: 15, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  icon: { padding: 4 },
});
