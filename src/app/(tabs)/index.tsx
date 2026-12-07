import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { NoFlyCard } from '@/components/NoFlyCard';
import { UpdateBanner } from '@/components/UpdateBanner';
import { Badge, Button, Card, Empty, Stat } from '@/components/ui';
import { DiveSummary, getStats, listDives } from '@/db/database';
import { useQuery } from '@/db/store';
import { getPreviousRun } from '@/diagnostics';
import { formatDate, formatHours, formatMinutes, formatTime } from '@/dive/summary';
import { colors, space } from '@/theme';

export default function LogbookScreen() {
  const dives = useQuery(listDives);
  const stats = useQuery(getStats);
  const crashed = getPreviousRun().crashed;

  const header = (
    <View style={styles.header}>
      <UpdateBanner />
      {crashed ? (
        <Card onPress={() => router.push('/diagnostics')} style={styles.crash}>
          <Text style={styles.crashTitle}>Poprzednie uruchomienie zakończyło się błędem</Text>
          <Text style={styles.crashText}>Stuknij, żeby zobaczyć szczegóły i udostępnić log.</Text>
        </Card>
      ) : null}
      <NoFlyCard />
      {stats.data && stats.data.dives > 0 ? (
        <Card onPress={() => router.push('/stats')}>
          <View style={styles.statsRow}>
            <Stat label="nurkowań" value={String(stats.data.dives)} />
            <Stat label="pod wodą" value={formatHours(stats.data.totalSec)} />
            <Stat label="maks. głębokość" value={stats.data.maxDepth?.toFixed(1) ?? '–'} unit="m" />
          </View>
          <Text style={styles.more}>Statystyki →</Text>
        </Card>
      ) : null}
    </View>
  );

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={styles.content}
      data={dives.data ?? []}
      keyExtractor={(d) => String(d.id)}
      ListHeaderComponent={header}
      renderItem={({ item, index }) => <DiveRow dive={item} showDate={index === 0 || dives.data?.[index - 1]?.datetime?.slice(0, 10) !== item.datetime?.slice(0, 10)} />}
      ListEmptyComponent={
        dives.loading ? undefined : (
          <Empty icon="water-outline" title="Logbook jest pusty" text="Zgraj nurkowania z komputera nurkowego przez Bluetooth.">
            <Button title="Zgraj nurkowania" icon="bluetooth" onPress={() => router.push('/sync')} />
          </Empty>
        )
      }
    />
  );
}

function DiveRow({ dive, showDate }: { dive: DiveSummary; showDate: boolean }) {
  const warnings = dive.ascentWarnings + dive.fastAscents;
  return (
    <>
      {showDate ? <Text style={styles.day}>{formatDate(dive.datetime)}</Text> : null}
      <Pressable style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]} onPress={() => router.push(`/dive/${dive.id}`)}>
        <View style={styles.number}>
          <Text style={styles.numberText}>{dive.number}</Text>
        </View>
        <View style={styles.main}>
          <Text style={styles.site} numberOfLines={1}>
            {dive.siteName ?? 'Bez miejsca'}
          </Text>
          <Text style={styles.meta}>
            {formatTime(dive.datetime)} · {dive.maxDepth?.toFixed(1) ?? '–'} m · {formatMinutes(dive.durationSec)} min
            {dive.tempMin !== null ? ` · ${Math.round(dive.tempMin)}°C` : ''}
            {dive.o2 && dive.o2 > 21.5 ? ` · EAN${Math.round(dive.o2)}` : ''}
          </Text>
        </View>
        {warnings > 0 ? <Badge text={`⚠ ${warnings}`} tone="warning" /> : null}
        <Ionicons name="chevron-forward" size={18} color={colors.muted} />
      </Pressable>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.l, paddingBottom: 40 },
  header: { gap: space.m, marginBottom: space.s },
  statsRow: { flexDirection: 'row', gap: space.s },
  more: { color: colors.accent, fontSize: 13, marginTop: space.xs },
  crash: { borderColor: colors.error },
  crashTitle: { color: colors.error, fontWeight: '700', fontSize: 15 },
  crashText: { color: colors.text, fontSize: 13, marginTop: 4 },
  day: { color: colors.muted, fontSize: 13, fontWeight: '700', marginTop: space.l, marginBottom: space.s },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.m,
    marginBottom: space.s,
  },
  number: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numberText: { color: colors.accent, fontWeight: '700', fontSize: 15 },
  main: { flex: 1 },
  site: { color: colors.text, fontSize: 16, fontWeight: '600' },
  meta: { color: colors.muted, fontSize: 13, marginTop: 2 },
});
