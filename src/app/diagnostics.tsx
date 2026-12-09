import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, Switch, Text, View } from 'react-native';

import type { SyncReport } from '@/ble/download';
import { Badge, Button, Card, SectionTitle } from '@/components/ui';
import { getMeta, setMeta } from '@/db/database';
import { useQuery } from '@/db/store';
import { getPreviousRun, readCurrentLog } from '@/diagnostics';
import { MessageGroup, summarizeLog } from '@/diagnosticsMessages';
import { formatTimestamp } from '@/dive/summary';
import { colors, space } from '@/theme';

import { tr } from '@/i18n';

const SEVERITY = {
  error: { icon: 'close-circle' as const, color: colors.error, label: tr('błąd') },
  warning: { icon: 'warning' as const, color: colors.warning, label: tr('ostrzeżenie') },
  info: { icon: 'information-circle' as const, color: colors.info, label: 'informacja' },
};

export default function DiagnosticsScreen() {
  const previous = getPreviousRun();
  const [log, setLog] = useState(readCurrentLog);
  const [showLog, setShowLog] = useState(false);
  const report = useQuery(async () => {
    const json = await getMeta('lastSyncReport');
    return json ? (JSON.parse(json) as SyncReport) : null;
  });
  const verbose = useQuery(async () => (await getMeta('verboseLog')) === '1');

  // Messages from the last download: this run's log, or the previous run's if
  // the app was restarted since.
  const source = /\[DL\] Start:/.test(log) ? log : (previous.log ?? '');
  const groups = useMemo(() => summarizeLog(source), [source]);

  const share = (text: string) => Share.share({ message: text.slice(-60000) }).catch(() => {});

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {previous.crashed ? (
        <Card style={{ borderColor: colors.error }}>
          <View style={styles.head}>
            <Ionicons name="bug" size={20} color={colors.error} />
            <Text style={[styles.title, { color: colors.error }]}>{tr('Poprzednie uruchomienie zakończyło się błędem')}</Text>
          </View>
          {previous.lastExit ? <Text style={styles.text}>{previous.lastExit}</Text> : null}
          <Button title={tr('Udostępnij log błędu')} icon="share-outline" variant="secondary" onPress={() => share(`${previous.lastExit ?? ''}\n\n${previous.log ?? ''}`)} />
        </Card>
      ) : null}

      <SectionTitle>{tr('Ostatnie zgrywanie')}</SectionTitle>
      {report.data ? (
        <Card>
          <View style={styles.head}>
            <Ionicons name={report.data.ok ? 'checkmark-circle' : 'alert-circle'} size={20} color={report.data.ok ? colors.accent : colors.error} />
            <Text style={styles.title}>{report.data.message}</Text>
          </View>
          <Text style={styles.text}>
            {formatTimestamp(report.data.at)} · {report.data.model} ({report.data.bleName}) · {report.data.durationSec} s
          </Text>
          <Text style={styles.text}>{tr('Odebrane:')}{' '}{report.data.received}{' '}{tr('· nowe:')}{' '}{report.data.added} · {report.data.incremental ? tr('tylko nowe') : 'wszystkie'}
          </Text>
          <View style={styles.badges}>
            <Badge text={tr('ostrzeżenia {warnings}', { warnings: report.data.warnings })} tone={report.data.warnings ? 'warning' : 'info'} />
            <Badge text={tr('błędy {errors}', { errors: report.data.errors })} tone={report.data.errors ? 'error' : 'info'} />
          </View>
        </Card>
      ) : (
        <Text style={styles.text}>{tr('Jeszcze nic nie zgrano.')}</Text>
      )}

      <SectionTitle>{tr('Komunikaty')}</SectionTitle>
      {groups.length === 0 ? (
        <Card>
          <View style={styles.head}>
            <Ionicons name="checkmark-circle" size={20} color={colors.accent} />
            <Text style={styles.title}>{tr('Brak ostrzeżeń i błędów')}</Text>
          </View>
        </Card>
      ) : (
        groups.map((g) => <GroupCard key={g.key} group={g} />)
      )}
      <Text style={styles.hint}>{tr('Komunikaty opisujące normalne zachowanie komputera (np. przerwy między profilami w pamięci i330R) są oznaczone jako informacje i nie są liczone jako ostrzeżenia.')}</Text>

      <SectionTitle>{tr('Log')}</SectionTitle>
      <Card>
        <View style={styles.switchRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{tr('Szczegółowy log Bluetooth')}</Text>
            <Text style={styles.text}>{tr('Zapisuje każdy pakiet. Włącz tylko do zgłaszania problemu: log rośnie do kilku MB.')}</Text>
          </View>
          <Switch
            value={verbose.data ?? false}
            onValueChange={(v) => setMeta('verboseLog', v ? '1' : '0')}
            trackColor={{ true: colors.accent, false: colors.border }}
          />
        </View>
      </Card>
      <View style={styles.buttons}>
        <Button
          title={showLog ? tr('Ukryj log') : tr('Pokaż log')}
          icon="document-text-outline"
          variant="secondary"
          onPress={() => {
            setLog(readCurrentLog());
            setShowLog((v) => !v);
          }}
        />
        <Button title={tr('Udostępnij log')} icon="share-outline" variant="secondary" onPress={() => share(readCurrentLog())} />
        <Button
          title={tr('Kopiuj log')}
          icon="copy-outline"
          variant="secondary"
          onPress={async () => {
            await Clipboard.setStringAsync(readCurrentLog().slice(-60000));
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          }}
        />
        {previous.log ? (
          <Button title={tr('Udostępnij log poprzedniego uruchomienia')} icon="time-outline" variant="secondary" onPress={() => share(previous.log ?? '')} />
        ) : null}
      </View>
      {showLog ? (
        <ScrollView style={styles.log} nestedScrollEnabled>
          <Text style={styles.logText} selectable>
            {log.slice(-30000)}
          </Text>
        </ScrollView>
      ) : null}
    </ScrollView>
  );
}

function GroupCard({ group }: { group: MessageGroup }) {
  const [open, setOpen] = useState(false);
  const sev = SEVERITY[group.severity];
  return (
    <Pressable onPress={() => setOpen((v) => !v)}>
      <Card>
        <View style={styles.head}>
          <Ionicons name={sev.icon} size={20} color={sev.color} />
          <Text style={styles.title}>{group.title}</Text>
          <Text style={[styles.count, { color: sev.color }]}>×{group.count}</Text>
        </View>
        <Text style={styles.text}>{group.explanation}</Text>
        {open ? (
          <Text style={styles.example}>
            {group.firstTime}
            {group.lastTime !== group.firstTime ? `–${group.lastTime}` : ''}: {group.example}
          </Text>
        ) : null}
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.l, gap: space.s, paddingBottom: 48 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.s, marginBottom: 4 },
  title: { color: colors.text, fontSize: 15, fontWeight: '700', flexShrink: 1 },
  count: { fontWeight: '700', marginLeft: 'auto' },
  text: { color: colors.muted, fontSize: 13, marginTop: 2, lineHeight: 18 },
  example: { color: colors.muted, fontSize: 11, fontFamily: 'monospace', marginTop: space.s },
  hint: { color: colors.muted, fontSize: 12, marginTop: space.s },
  badges: { flexDirection: 'row', gap: space.s, marginTop: space.s },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  buttons: { gap: space.s, marginTop: space.s },
  log: { maxHeight: 400, backgroundColor: colors.surface, borderRadius: 8, padding: space.s, marginTop: space.s },
  logText: { color: colors.muted, fontSize: 10, fontFamily: 'monospace' },
});
