import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { FlatList, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { Badge, Button, Empty } from '@/components/ui';
import { DiveSummary, getVisibility, listDeviceCounts, listDives, setShowOtherComputers } from '@/db/database';
import { useQuery } from '@/db/store';
import { countDuplicates } from '@/dive/duplicates';
import { formatDate, formatMinutes, formatTime } from '@/dive/summary';
import { colors, space } from '@/theme';

export default function LogbookScreen() {
  const dives = useQuery(listDives);
  const devices = useQuery(listDeviceCounts);
  const duplicates = useQuery(countDuplicates);
  const main = devices.data?.find((d) => d.isMain);
  const others = (devices.data ?? []).filter((d) => !d.isMain && d.dives > 0);
  const otherCount = others.reduce((n, d) => n + d.dives, 0);
  const visibility = useQuery(getVisibility);
  const showingOthers = !!visibility.data?.showOthers;

  const header =
    others.length || duplicates.data ? (
      <View style={styles.header}>
        {others.length ? (
          <View style={styles.toggle}>
            <View style={{ flex: 1 }}>
              <Text style={styles.toggleTitle}>Inne zegarki ({otherCount} nurk.)</Text>
              <Text style={styles.toggleHint} numberOfLines={2}>
                Główny: {main ? `${main.model}${main.serial ? ` ${main.serial}` : ''}` : '–'}. Inne: {others.map((d) => `${d.model}${d.serial ? ` ${d.serial}` : ''}`).join(', ')}
              </Text>
            </View>
            <Switch
              value={showingOthers}
              onValueChange={(v) => setShowOtherComputers(v)}
              trackColor={{ true: colors.accent, false: colors.border }}
              thumbColor={colors.text}
            />
          </View>
        ) : null}
        {duplicates.data ? (
          <Pressable onPress={() => router.push('/duplicates')} style={styles.dupBanner}>
            <Ionicons name="copy-outline" size={18} color={colors.warning} />
            <Text style={styles.dupText}>Potencjalne duplikaty: {duplicates.data}</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>
    ) : undefined;

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={styles.content}
      ListHeaderComponent={header}
      data={dives.data ?? []}
      keyExtractor={(d) => String(d.id)}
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
        {dive.otherComputer ? <Badge text={dive.otherComputer.replace(/^Aqualung /, '')} tone="info" /> : null}
        {dive.timeConflict ? <Ionicons name="time-outline" size={18} color={colors.warning} /> : null}
        {warnings > 0 ? <Badge text={`⚠ ${warnings}`} tone="warning" /> : null}
        <Ionicons name="chevron-forward" size={18} color={colors.muted} />
      </Pressable>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: space.l, paddingBottom: 40 },
  header: { gap: space.s, marginTop: space.m },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.m,
  },
  toggleTitle: { color: colors.text, fontSize: 15, fontWeight: '600' },
  toggleHint: { color: colors.muted, fontSize: 12, marginTop: 2 },
  dupBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.warning,
    padding: space.m,
  },
  dupText: { color: colors.text, fontSize: 15, fontWeight: '600', flex: 1 },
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
