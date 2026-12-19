import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import { Badge, Button, Card, Empty, SectionTitle } from '@/components/ui';
import {
  dismissDuplicate,
  listDismissedPairs,
  listHiddenDuplicates,
  listProfiles,
  mergeDuplicate,
  restoreDuplicate,
} from '@/db/database';
import { useQuery } from '@/db/store';
import { candidateIds, DuplicatePair, findDuplicates } from '@/dive/duplicates';
import { formatDate, formatMinutes, formatTime } from '@/dive/summary';
import { colors, space } from '@/theme';

import { tr } from '@/i18n';

const A_COLOR = colors.accent;
const B_COLOR = colors.warning;

/** Probable duplicates (same dive on two computers or with a broken clock), compared side by side. */
export default function DuplicatesScreen() {
  const profiles = useQuery(() => listProfiles(candidateIds));
  const dismissed = useQuery(listDismissedPairs);
  const hidden = useQuery(listHiddenDuplicates);
  const pairs = useMemo(
    () => (profiles.data && dismissed.data ? findDuplicates(profiles.data, dismissed.data) : null),
    [profiles.data, dismissed.data],
  );

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.lead}>{tr('Para jest podejrzana, gdy profil nurkowania, czas trwania, głębokość i temperatura wody są prawie takie same. Data tylko pomaga, bo zegar komputera mógł być źle ustawiony.')}</Text>
      {pairs === null ? null : pairs.length === 0 ? (
        <Empty icon="checkmark-circle-outline" title={tr('Brak podejrzanych par')} text={tr('Nie widzę nurkowań zapisanych dwa razy.')} />
      ) : (
        pairs.map((p) => <PairCard key={`${p.a.id}-${p.b.id}`} pair={p} />)
      )}

      {hidden.data?.length ? (
        <>
          <SectionTitle>{tr('Ukryte duplikaty ({length})', { length: hidden.data.length })}</SectionTitle>
          {hidden.data.map((h) => (
            <Card key={h.id} style={styles.hiddenRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.small}>
                  {formatDate(h.datetime)} {formatTime(h.datetime)} · {h.maxDepth?.toFixed(1) ?? '–'} m · {formatMinutes(h.durationSec)} min
                </Text>
                <Text style={styles.muted}>{h.device ?? 'komputer'}{' '}{tr('· kopia nurkowania #')}{h.keepId}</Text>
              </View>
              <Pressable onPress={() => restoreDuplicate(h.id)} hitSlop={8}>
                <Text style={styles.link}>{tr('Przywróć')}</Text>
              </Pressable>
            </Card>
          ))}
        </>
      ) : null}
    </ScrollView>
  );
}

function PairCard({ pair }: { pair: DuplicatePair }) {
  const { a, b } = pair;
  const sure = pair.score >= 85;
  const keep = async (keepId: number, hideId: number) => {
    await mergeDuplicate(keepId, hideId);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  };
  const rows: [string, string, string][] = [
    [tr('Data'), `${formatDate(a.datetime)} ${formatTime(a.datetime)}`, `${formatDate(b.datetime)} ${formatTime(b.datetime)}`],
    [tr('Komputer'), a.device ?? '–', b.device ?? '–'],
    [tr('Czas'), `${formatMinutes(a.durationSec)} min`, `${formatMinutes(b.durationSec)} min`],
    [tr('Maks. głęb.'), `${a.maxDepth?.toFixed(1) ?? '–'} m`, `${b.maxDepth?.toFixed(1) ?? '–'} m`],
    [tr('Śr. głęb.'), a.avgDepth ? `${a.avgDepth.toFixed(1)} m` : '–', b.avgDepth ? `${b.avgDepth.toFixed(1)} m` : '–'],
    [tr('Woda'), a.tempMin !== null ? `${a.tempMin.toFixed(1)}°C` : '–', b.tempMin !== null ? `${b.tempMin.toFixed(1)}°C` : '–'],
    [tr('Miejsce'), a.siteName ?? (a.lat !== null ? 'GPS' : '–'), b.siteName ?? (b.lat !== null ? 'GPS' : '–')],
  ];

  return (
    <Card style={{ gap: space.s }}>
      <View style={styles.head}>
        <Text style={styles.title}>{sure ? tr('Prawie na pewno to samo nurkowanie') : tr('Możliwy duplikat')}</Text>
        <Badge text={`${pair.score}%`} tone={sure ? 'warning' : 'info'} />
      </View>
      <Overlay a={a.profile} b={b.profile} />
      <Text style={styles.muted}>{tr('Różnica profilu')}{' '}{pair.rmse.toFixed(1)} m
        {pair.minutesApart !== null ? tr(' · godziny różnią się o {v}', { v: pair.minutesApart >= 120 ? `${Math.round(pair.minutesApart / 60)} h` : `${pair.minutesApart} min` }) : ''}
      </Text>
      <View style={styles.table}>
        <View style={styles.tr}>
          <Text style={[styles.th, { flex: 1 }]} />
          <Text style={[styles.th, { color: A_COLOR }]} onPress={() => router.push(`/dive/${a.id}`)}>
            A ›
          </Text>
          <Text style={[styles.th, { color: B_COLOR }]} onPress={() => router.push(`/dive/${b.id}`)}>
            B ›
          </Text>
        </View>
        {rows.map(([label, va, vb]) => (
          <View key={label} style={styles.tr}>
            <Text style={[styles.td, styles.label]}>{label}</Text>
            <Text style={styles.td} numberOfLines={1}>
              {va}
            </Text>
            <Text style={styles.td} numberOfLines={1}>
              {vb}
            </Text>
          </View>
        ))}
      </View>
      <View style={styles.buttons}>
        <View style={{ flex: 1 }}>
          <Button title={tr('Zostaw A')} variant="secondary" onPress={() => keep(a.id, b.id)} />
        </View>
        <View style={{ flex: 1 }}>
          <Button title={tr('Zostaw B')} variant="secondary" onPress={() => keep(b.id, a.id)} />
        </View>
      </View>
      <Pressable onPress={() => dismissDuplicate(a.id, b.id)} hitSlop={6}>
        <Text style={[styles.link, { textAlign: 'center' }]}>{tr('To dwa różne nurkowania')}</Text>
      </Pressable>
      <Text style={styles.hint}>{tr('Ukryte nurkowanie zostaje w kopii i na liście poniżej. GPS, miejsce, notatki i zdjęcia przechodzą na to, które zostaje.')}</Text>
    </Card>
  );
}

function Overlay({ a, b }: { a: [number, number][]; b: [number, number][] }) {
  const W = 300;
  const H = 110;
  const maxT = Math.max(a[a.length - 1]?.[0] ?? 1, b[b.length - 1]?.[0] ?? 1, 1);
  const maxD = Math.max(...a.map((p) => p[1]), ...b.map((p) => p[1]), 1) * 1.1;
  const path = (pts: [number, number][]) =>
    pts.map(([t, d], i) => `${i ? 'L' : 'M'}${((t / maxT) * W).toFixed(1)},${((d / maxD) * H).toFixed(1)}`).join(' ');
  return (
    <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
      <Rect x={0} y={0} width={W} height={H} fill={colors.background} rx={8} />
      <Path d={path(a)} stroke={A_COLOR} strokeWidth={2} fill="none" />
      <Path d={path(b)} stroke={B_COLOR} strokeWidth={2} fill="none" strokeDasharray="5,3" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.l, paddingBottom: 48, gap: space.m },
  lead: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  title: { color: colors.text, fontSize: 15, fontWeight: '700', flex: 1 },
  muted: { color: colors.muted, fontSize: 12 },
  small: { color: colors.text, fontSize: 14 },
  hint: { color: colors.muted, fontSize: 11, lineHeight: 15 },
  link: { color: colors.accent, fontSize: 14, fontWeight: '700' },
  table: { borderTopWidth: 1, borderColor: colors.border },
  tr: { flexDirection: 'row', borderBottomWidth: 1, borderColor: colors.border, paddingVertical: 5 },
  th: { flex: 1.3, color: colors.text, fontSize: 14, fontWeight: '700' },
  td: { flex: 1.3, color: colors.text, fontSize: 13 },
  label: { flex: 1, color: colors.muted },
  buttons: { flexDirection: 'row', gap: space.s },
  hiddenRow: { flexDirection: 'row', alignItems: 'center', gap: space.m },
});
