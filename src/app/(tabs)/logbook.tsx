import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { memo, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { chipStyles, countOptions, DIVE_FILTER_KEYS, FilterBar, FilterDef, NO_COUNTRY } from '@/components/FilterBar';
import { Badge, Button, Empty } from '@/components/ui';
import { DiveSummary, getVisibility, listDeviceCounts, listDives, setShowOtherComputers, updateDive } from '@/db/database';
import { useQuery } from '@/db/store';
import { countDuplicates } from '@/dive/duplicates';
import { diveCountry, flag } from '@/dive/stats';
import { formatDate, formatMinutes, formatTime, MONTHS } from '@/dive/summary';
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
  const [filter, setFilter] = useState<Record<string, string | undefined>>({});
  // Filters set from another screen (tap a country, year, site… on Start): applied once per tap.
  const params = useLocalSearchParams<Record<string, string>>();
  const [appliedAt, setAppliedAt] = useState<string | undefined>();
  if (params.t && params.t !== appliedAt) {
    setAppliedAt(params.t);
    setFilter(Object.fromEntries(DIVE_FILTER_KEYS.map((k) => [k, params[k] || undefined])));
  }

  // Values of each filter with their dive counts.
  const deviceLabels = useMemo(() => new Map((devices.data ?? []).map((d) => [d.id, d.label])), [devices.data]);
  const valueOf = useMemo(
    () => ({
      country: (d: DiveSummary) => {
        const c = diveCountry(d);
        return c ? { key: c.cc ?? c.name, label: `${flag(c.cc)} ${c.name}` } : { key: NO_COUNTRY, label: `🏳️ ${tr('Inne')}` };
      },
      year: (d: DiveSummary) => (d.datetime ? { key: d.datetime.slice(0, 4), label: d.datetime.slice(0, 4) } : null),
      month: (d: DiveSummary) => (d.datetime ? { key: d.datetime.slice(0, 7), label: `${MONTHS[Number(d.datetime.slice(5, 7)) - 1]} ${d.datetime.slice(0, 4)}` } : null),
      site: (d: DiveSummary) => (d.siteName ? { key: d.siteName, label: d.siteName } : null),
      device: (d: DiveSummary) => (d.deviceId !== null ? { key: String(d.deviceId), label: deviceLabels.get(d.deviceId) ?? '?' } : null),
    }),
    [deviceLabels],
  );
  const filters = useMemo((): FilterDef[] => {
    const all = dives.data ?? [];
    const count = (fits: (d: DiveSummary) => boolean) => all.reduce((n, d) => n + (fits(d) ? 1 : 0), 0);
    const marks: FilterDef['options'] = [
      { key: 'favorite', label: tr('Ulubione'), icon: 'heart', color: colors.error, count: count(MARKS.favorite) },
      { key: 'fix', label: tr('Do poprawy'), icon: 'flag', color: colors.warning, count: count(MARKS.fix) },
      { key: 'nogps', label: tr('Bez GPS'), icon: 'navigate-outline', color: colors.warning, count: count(MARKS.nogps) },
      { key: 'alarm', label: tr('Alarmy wynurzania'), icon: 'warning-outline', color: colors.dive, count: count(MARKS.alarm) },
    ];
    // Filters that only come from other screens: shown in the bar only while set.
    const only = (key: string, label: string, icon: FilterDef['icon'], optionLabel: string, fits: (d: DiveSummary) => boolean): FilterDef[] =>
      filter[key] ? [{ key, label, icon, options: [{ key: filter[key]!, label: optionLabel, count: count(fits) }], total: all.length }] : [];
    const period = filter.period?.split('~');
    return [
      { key: 'mark', label: tr('Oznaczenia'), icon: 'heart-outline', options: marks.filter((o) => o.count > 0 || (o.key !== 'nogps' && o.key !== 'alarm') || o.key === filter.mark), total: all.length, always: true },
      { key: 'country', label: tr('Kraj'), icon: 'flag-outline', options: otherLast(countOptions(all, valueOf.country)), total: all.length },
      { key: 'year', label: tr('Rok'), icon: 'calendar-outline', options: countOptions(all, valueOf.year, true), total: all.length },
      ...only('month', tr('Miesiąc'), 'calendar-outline', filter.month ? `${MONTHS[Number(filter.month.slice(5, 7)) - 1]} ${filter.month.slice(0, 4)}` : '', (d) => valueOf.month(d)?.key === filter.month),
      ...only('period', tr('Wyjazd'), 'airplane-outline', period ? `${formatDate(period[0])} – ${formatDate(period[1])}` : '', (d) => inPeriod(d, filter.period)),
      ...only('site', tr('Miejsce'), 'location-outline', filter.site ?? '', (d) => d.siteName === filter.site),
      { key: 'device', label: tr('Zegarek'), icon: 'watch-outline', options: countOptions(all, valueOf.device), total: all.length },
    ];
  }, [dives.data, valueOf, filter]);
  const shown = useMemo(
    () =>
      (dives.data ?? []).filter(
        (d) => FILTER_KEYS.every((k) => !filter[k] || valueOf[k](d)?.key === filter[k]) && (!filter.mark || MARKS[filter.mark as MarkKey]?.(d) !== false) && inPeriod(d, filter.period),
      ),
    [dives.data, filter, valueOf],
  );

  const filterBar = (dives.data?.length ?? 0) > 0 ? (
    <FilterBar filters={filters} value={filter} onChange={setFilter} shown={shown.length} total={dives.data?.length ?? 0} noun={[tr('nurkowania'), tr('nurkowań'), tr('nurkowań')]}>
      {filter.mark === 'nogps' && shown.length ? (
        <Pressable onPress={() => router.push('/import')} style={chipStyles.chip} hitSlop={6}>
          <Ionicons name="download-outline" size={13} color={colors.accent} />
          <Text style={chipStyles.chipText}>{tr('Uzupełnij GPS')}</Text>
        </Pressable>
      ) : null}
    </FilterBar>
  ) : null;

  const header =
    others.length || duplicates.data || filterBar ? (
      <View style={styles.header}>
        {filterBar}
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

type FilterKey = 'country' | 'year' | 'month' | 'site' | 'device';
const FILTER_KEYS: FilterKey[] = ['country', 'year', 'month', 'site', 'device'];

/** „Inne” (no known country) at the end of the country list. */
function otherLast<T extends { key: string }>(options: T[]): T[] {
  return [...options.filter((o) => o.key !== NO_COUNTRY), ...options.filter((o) => o.key === NO_COUNTRY)];
}

/** Period filter „YYYY-MM-DD~YYYY-MM-DD” (a trip from Start); no period = every dive fits. */
function inPeriod(d: DiveSummary, period: string | undefined): boolean {
  if (!period) return true;
  const [from, to] = period.split('~');
  const day = d.datetime?.slice(0, 10);
  return !!day && day >= from && day <= to;
}

/** „Oznaczenia” filter: marks set by hand and dives without a position. */
const MARKS = {
  favorite: (d: DiveSummary) => d.favorite,
  fix: (d: DiveSummary) => d.needsFix,
  nogps: (d: DiveSummary) => !d.hasGps,
  alarm: (d: DiveSummary) => d.ascentWarnings + d.fastAscents > 0,
};
type MarkKey = keyof typeof MARKS;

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
        {dive.needsFix ? <Ionicons name="flag" size={15} color={colors.warning} accessibilityLabel={tr('Do poprawy')} /> : null}
        {dive.otherComputer ? <Badge text={dive.otherComputer} tone="info" /> : null}
        {!dive.hasGps ? <Ionicons name="navigate-outline" size={15} color={colors.muted} /> : null}
        {dive.timeConflict ? <Ionicons name="time-outline" size={18} color={colors.warning} /> : null}
        {warnings > 0 ? <Badge text={`↑ ${warnings}`} tone="dive" /> : null}
        <Ionicons name="chevron-forward" size={18} color={colors.muted} />
        <Pressable
          onPress={() => updateDive(dive.id, { favorite: dive.favorite ? 0 : 1 })}
          style={styles.heart}
          hitSlop={10}
          accessibilityLabel={dive.favorite ? tr('Ulubione') : tr('Dodaj do ulubionych')}
        >
          <Ionicons name={dive.favorite ? 'heart' : 'heart-outline'} size={17} color={dive.favorite ? colors.error : colors.muted} />
        </Pressable>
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
  heart: { position: 'absolute', right: 6, bottom: 4, padding: 2 },
  number: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  main: { flex: 1 },
  site: { color: colors.text, fontSize: 16, fontWeight: '600' },
  meta: { color: colors.muted, fontSize: 12, marginTop: 1 },
});
