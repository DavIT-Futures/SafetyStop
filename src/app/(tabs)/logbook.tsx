import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { memo, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Badge, Button, Empty } from '@/components/ui';
import { DiveSummary, getVisibility, listDeviceCounts, listDives, setShowOtherComputers } from '@/db/database';
import { useQuery } from '@/db/store';
import { countDuplicates } from '@/dive/duplicates';
import { diveCountry, flag } from '@/dive/stats';
import { formatDate, formatMinutes, formatTime } from '@/dive/summary';
import { confirmTrash } from '@/dive/restore';
import { thumbPath } from '@/dive/thumb';
import { colors, space } from '@/theme';

import { tr } from '@/i18n';

export default function LogbookScreen() {
  const dives = useQuery(listDives);
  const devices = useQuery(listDeviceCounts);
  const duplicates = useQuery(countDuplicates);
  const main = devices.data?.find((d) => d.isMain);
  const others = (devices.data ?? []).filter((d) => !d.isMain && d.dives > 0);
  const otherCount = others.reduce((n, d) => n + d.dives, 0);
  const visibility = useQuery(getVisibility);
  const showingOthers = !!visibility.data?.showOthers;
  const [onlyNoGps, setOnlyNoGps] = useState(false);
  const noGps = useMemo(() => (dives.data ?? []).filter((d) => !d.hasGps), [dives.data]);
  const shown = onlyNoGps ? noGps : (dives.data ?? []);

  const gpsChip = noGps.length ? (
    <View style={styles.chips}>
      <Pressable onPress={() => setOnlyNoGps(!onlyNoGps)} style={[styles.chip, onlyNoGps && styles.chipOn]} hitSlop={6}>
        <Ionicons name={onlyNoGps ? 'close' : 'navigate-outline'} size={13} color={onlyNoGps ? colors.onAccent : colors.warning} />
        <Text style={[styles.chipText, onlyNoGps && styles.chipTextOn]}>
          {onlyNoGps ? tr('Pokaż wszystkie') : tr('{n} bez GPS', { n: noGps.length })}
        </Text>
      </Pressable>
      {onlyNoGps ? (
        <Pressable onPress={() => router.push('/import')} style={styles.chip} hitSlop={6}>
          <Ionicons name="download-outline" size={13} color={colors.accent} />
          <Text style={styles.chipText}>{tr('Uzupełnij GPS')}</Text>
        </Pressable>
      ) : null}
    </View>
  ) : null;

  const header =
    others.length || duplicates.data || gpsChip ? (
      <View style={styles.header}>
        {gpsChip}
        {others.length ? (
          <View style={styles.toggle}>
            <View style={{ flex: 1 }}>
              <Text style={styles.toggleTitle}>{tr('Inne zegarki ({otherCount} nurk.)', { otherCount })}</Text>
              <Text style={styles.toggleHint} numberOfLines={2}>{tr('Główny:')}{' '}{main?.label ?? '–'}. Inne: {others.map((d) => d.label).join(', ')}
              </Text>
            </View>
            <Switch
              value={showingOthers}
              onValueChange={(v) => setShowOtherComputers(v)}
              trackColor={{ true: colors.accent, false: colors.border }}
              thumbColor="#FFFFFF"
            />
          </View>
        ) : null}
        {duplicates.data ? (
          <Pressable onPress={() => router.push('/duplicates')} style={styles.dupBanner}>
            <Ionicons name="copy-outline" size={18} color={colors.warning} />
            <Text style={styles.dupText}>{tr('Potencjalne duplikaty: {data}', { data: duplicates.data })}</Text>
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
      data={shown}
      keyExtractor={(d) => String(d.id)}
      renderItem={({ item, index }) => <DiveRow dive={item} showDate={index === 0 || shown[index - 1]?.datetime?.slice(0, 10) !== item.datetime?.slice(0, 10)} />}
      ListEmptyComponent={
        dives.loading ? undefined : (
          <Empty icon="water-outline" title={tr('Logbook jest pusty')} text={tr('Zgraj nurkowania z komputera nurkowego przez Bluetooth albo zaimportuj je z DiverLog+.')}>
            <Button title={tr('Zgraj nurkowania')} icon="bluetooth" onPress={() => router.push('/sync')} />
            <Button title={tr('Import nurkowań')} icon="download-outline" variant="secondary" onPress={() => router.push('/import')} />
          </Empty>
        )
      }
    />
  );
}

const THUMB_W = 64;
const THUMB_H = 40;

/** Small profile shape, drawn from the stored thumbnail (no raw samples on the list). */
const ProfileThumb = memo(function ProfileThumb({ thumb }: { thumb: string | null }) {
  const path = useMemo(() => (thumb ? thumbPath(thumb, THUMB_W, THUMB_H) : ''), [thumb]);
  return (
    <View style={styles.thumb}>
      {path ? (
        <Svg width={THUMB_W} height={THUMB_H}>
          <Path d={path} fill={colors.accent} fillOpacity={0.18} stroke={colors.accent} strokeWidth={1.5} strokeLinejoin="round" />
        </Svg>
      ) : (
        <Ionicons name="water-outline" size={18} color={colors.muted} />
      )}
    </View>
  );
});

const DiveRow = memo(function DiveRow({ dive, showDate }: { dive: DiveSummary; showDate: boolean }) {
  const warnings = dive.ascentWarnings + dive.fastAscents;
  const country = useMemo(() => diveCountry(dive), [dive]);
  return (
    <>
      {showDate ? <Text style={styles.day}>{formatDate(dive.datetime)}</Text> : null}
      <Pressable style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]} onPress={() => router.push(`/dive/${dive.id}`)}
        onLongPress={() => confirmTrash(dive.id)}
        delayLongPress={500}
      >
        <ProfileThumb thumb={dive.thumb} />
        <View style={styles.main}>
          <Text style={styles.site} numberOfLines={1}>
            <Text style={styles.number}>#{dive.number} </Text>
            {dive.siteName ?? tr('Bez miejsca')}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {country ? `${flag(country.cc)} ${country.name} · ` : ''}
            {formatTime(dive.datetime)}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {dive.maxDepth?.toFixed(1) ?? '–'} m · {formatMinutes(dive.durationSec)} min
            {dive.tempMin !== null ? ` · ${Math.round(dive.tempMin)}°C` : ''}
            {dive.o2 && dive.o2 > 21.5 ? tr(' · EAN{round}', { round: Math.round(dive.o2) }) : ''}
          </Text>
        </View>
        {dive.otherComputer ? <Badge text={dive.otherComputer} tone="info" /> : null}
        {!dive.hasGps ? <Ionicons name="navigate-outline" size={15} color={colors.muted} /> : null}
        {dive.timeConflict ? <Ionicons name="time-outline" size={18} color={colors.warning} /> : null}
        {warnings > 0 ? <Badge text={`↑ ${warnings}`} tone="dive" /> : null}
        <Ionicons name="chevron-forward" size={18} color={colors.muted} />
      </Pressable>
    </>
  );
});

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
  chips: { flexDirection: 'row', gap: space.s, flexWrap: 'wrap' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { color: colors.text, fontSize: 12, fontWeight: '600' },
  chipTextOn: { color: colors.onAccent },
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
  thumb: {
    width: THUMB_W,
    height: THUMB_H,
    borderRadius: 6,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  number: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  main: { flex: 1 },
  site: { color: colors.text, fontSize: 16, fontWeight: '600' },
  meta: { color: colors.muted, fontSize: 12, marginTop: 1 },
});
