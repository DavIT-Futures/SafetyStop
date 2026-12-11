import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { ComponentProps, useMemo, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { NO_COUNTRY, openLogbook } from '@/components/FilterBar';
import { HelpIcon } from '@/components/HelpIcon';
import { NoFlyCard } from '@/components/NoFlyCard';
import { WorldMap } from '@/components/WorldMap';
import { Button, Card, Empty, SectionTitle } from '@/components/ui';
import { countTimeConflicts, statsDives } from '@/db/database';
import { useQuery } from '@/db/store';
import { getPreviousRun } from '@/diagnostics';
import { countDuplicates } from '@/dive/duplicates';
import { computeStats, flag, Stats } from '@/dive/stats';
import { worldStats } from '@/dive/world';
import { saveBoatPosition } from '@/import/apply';
import { formatDate, formatHours, formatMinutes } from '@/dive/summary';
import { plural, tr } from '@/i18n';
import { colors, radius, space } from '@/theme';


/** Start screen: the logbook at a glance. */
export default function DashboardScreen() {
  const dives = useQuery(statsDives);
  const conflicts = useQuery(countTimeConflicts);
  const duplicates = useQuery(countDuplicates);
  const s = useMemo(() => (dives.data ? computeStats(dives.data) : null), [dives.data]);
  const world = useMemo(() => (dives.data ? worldStats(dives.data) : null), [dives.data]);
  const crashed = getPreviousRun().crashed;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <NoFlyCard />
      {crashed ? (
        <Card onPress={() => router.push('/diagnostics')} style={styles.crash}>
          <Text style={styles.crashTitle}>{tr('Poprzednie uruchomienie zakończyło się błędem')}</Text>
          <Text style={styles.crashText}>{tr('Stuknij, żeby zobaczyć szczegóły i udostępnić log.')}</Text>
        </Card>
      ) : null}
      {s && s.total > 0 ? <WorldSection s={s} world={world} /> : null}
      <TodoCard conflicts={conflicts.data ?? null} duplicates={duplicates.data ?? 0} />
      {!s ? null : s.total === 0 ? (
        <Empty icon="water-outline" title={tr('Witaj w SafetyStop')} text={tr('Zgraj nurkowania z komputera nurkowego albo zaimportuj je z DiverLog+, a tutaj pojawią się Twoje statystyki, kraje i wyjazdy.')}>
          <Button title={tr('Zgraj nurkowania')} icon="bluetooth" onPress={() => router.push('/sync')} />
          <Button title={tr('Import nurkowań')} icon="download-outline" variant="secondary" onPress={() => router.push('/import')} />
        </Empty>
      ) : (
        <Dashboard s={s} />
      )}
    </ScrollView>
  );
}

/** Map of visited countries and the country list, shown first on Start. */
function WorldSection({ s, world }: { s: Stats; world: ReturnType<typeof worldStats> | null }) {
  const [allCountries, setAllCountries] = useState(false);
  const countries = allCountries ? s.countries : s.countries.slice(0, 8);
  // Dives without a known country: „Inne”, tappable like a country.
  const other = s.total - s.countries.reduce((n, c) => n + c.dives, 0);

  return (
    <>
      {world && world.points.length + world.visited.size > 0 ? (
        <>
          <SectionTitle right={<HelpIcon topic="world" />}>{tr('Mój świat')}</SectionTitle>
          <Card style={styles.worldCard}>
            <Pressable onPress={() => router.push('/dive-map')} accessibilityLabel={tr('Mapa moich nurkowań')}>
              <View pointerEvents="none">
                <WorldMap visited={world.visited} points={world.points} />
              </View>
              <View style={styles.expand} pointerEvents="none">
                <Ionicons name="expand" size={14} color={colors.text} />
                <Text style={styles.expandText}>{tr('Powiększ')}</Text>
              </View>
            </Pressable>
            <Pressable style={styles.worldRow} onPress={() => router.push('/world')} hitSlop={6}>
              <Text style={styles.worldText}>
                {`${world.visited.size} ${plural(world.visited.size, 'kraj', 'kraje', 'krajów')} · ${tr('{n} z 6 kontynentów', { n: world.continents.size })}`}
              </Text>
              <Text style={styles.link}>{tr('Mapa i wykresy')}</Text>
              <Ionicons name="chevron-forward" size={16} color={colors.accent} />
            </Pressable>
          </Card>
        </>
      ) : null}

      {s.countries.length || other > 0 ? (
        <>
          <SectionTitle>{tr('Kraje')}</SectionTitle>
          <View style={styles.countries}>
            {countries.map((c) => (
              <Pressable
                key={c.cc ?? c.name}
                style={({ pressed }) => [styles.country, pressed && { opacity: 0.7 }]}
                onPress={() => openLogbook({ country: c.cc ?? c.name })}
                accessibilityLabel={tr('Nurkowania: {name}', { name: c.name })}
              >
                <Text style={styles.flag}>{flag(c.cc)}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.countryName} numberOfLines={1}>
                    {c.name}
                  </Text>
                  <Text style={styles.countryMeta}>
                    {tr('{n} nurk.', { n: c.dives })}
                    {c.sites ? ` · ${c.sites} ${plural(c.sites, 'miejsce', 'miejsca', 'miejsc')}` : ''}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={14} color={colors.muted} />
              </Pressable>
            ))}
            {other > 0 ? (
              <Pressable
                style={({ pressed }) => [styles.country, pressed && { opacity: 0.7 }]}
                onPress={() => openLogbook({ country: NO_COUNTRY })}
                accessibilityLabel={tr('Nurkowania bez kraju')}
              >
                <Text style={styles.flag}>🏳️</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.countryName} numberOfLines={1}>
                    {tr('Inne')}
                  </Text>
                  <Text style={styles.countryMeta}>{tr('{n} nurk. bez kraju', { n: other })}</Text>
                </View>
                <Ionicons name="chevron-forward" size={14} color={colors.muted} />
              </Pressable>
            ) : null}
          </View>
          {s.countries.length > 8 ? (
            <Pressable onPress={() => setAllCountries(!allCountries)} hitSlop={8}>
              <Text style={styles.link}>{allCountries ? tr('Mniej') : tr('Wszystkie ({length})', { length: s.countries.length })}</Text>
            </Pressable>
          ) : null}
          {s.unassigned ? (
            <Text style={styles.hint}>{tr('Kraj liczy się z miejsca albo z GPS nurkowania. {unassigned} nurk. bez miejsca: przypisz je w Logbooku.', { unassigned: s.unassigned })}</Text>
          ) : null}
        </>
      ) : null}

    </>
  );
}

function Dashboard({ s }: { s: Stats }) {
  const trip = s.trip;

  return (
    <>
      <Card onPress={() => router.push('/stats')} style={styles.hero}>
        <Text style={styles.heroNumber}>{s.total}</Text>
        <Text style={styles.heroLabel}>{tr('{plural} · {hours} pod wodą', { plural: plural(s.total, 'nurkowanie', 'nurkowania', 'nurkowań'), hours: formatHours(s.totalSec) })}</Text>
        <View style={styles.tiles}>
          <Tile icon="arrow-down" value={s.maxDepth?.toFixed(1) ?? '–'} unit="m" label={tr('maks.')} onPress={s.deepest ? () => router.push(`/dive/${s.deepest!.id}`) : undefined} />
          <Tile icon="flag-outline" value={String(s.countries.filter((c) => c.cc).length || s.countries.length)} label={plural(s.countries.length, 'kraj', 'kraje', 'krajów')} onPress={() => router.push('/world')} />
          <Tile icon="location-outline" value={String(s.siteCount)} label={plural(s.siteCount, 'miejsce', 'miejsca', 'miejsc')} onPress={() => router.navigate('/sites')} />
          <Tile icon="calendar-outline" value={String(s.days)} label={plural(s.days, 'dzień', 'dni', 'dni')} onPress={() => openLogbook({})} />
        </View>
      </Card>

      {trip && trip.dives > 1 ? (
        <>
          <SectionTitle>{trip.recent ? tr('Ten wyjazd') : tr('Ostatni wyjazd')}</SectionTitle>
          <Card onPress={() => openLogbook({ period: `${trip.from.slice(0, 10)}~${trip.to.slice(0, 10)}` })}>
            <Text style={styles.tripTitle}>
              {trip.countries.length ? trip.countries.join(', ') : tr('Nurkowania')}
            </Text>
            <Text style={styles.muted}>
              {formatDate(trip.from) === formatDate(trip.to) ? formatDate(trip.from) : `${formatDate(trip.from)} – ${formatDate(trip.to)}`}
            </Text>
            <View style={styles.tiles}>
              <Tile value={String(trip.dives)} label={plural(trip.dives, 'nurkowanie', 'nurkowania', 'nurkowań')} />
              <Tile value={formatHours(trip.totalSec)} label={tr('pod wodą')} />
              <Tile value={trip.maxDepth?.toFixed(1) ?? '–'} unit="m" label={tr('maks.')} />
            </View>
          </Card>
          {trip.recent ? <SavePositionButton /> : null}
        </>
      ) : null}

      {s.last ? (
        <>
          <SectionTitle>{tr('Ostatnie nurkowanie')}</SectionTitle>
          <Card onPress={() => router.push(`/dive/${s.last!.id}`)}>
            <View style={styles.lastRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.tripTitle} numberOfLines={1}>
                  {s.last.siteName ?? tr('Bez miejsca')}
                </Text>
                <Text style={styles.muted}>
                  {[formatDate(s.last.datetime), s.last.datetime?.slice(11, 16)].filter(Boolean).join(', ')}
                </Text>
              </View>
              <View style={styles.lastStats}>
                <Text style={styles.lastValue}>{s.last.maxDepth?.toFixed(1) ?? '–'} m</Text>
                <Text style={styles.muted}>{formatMinutes(s.last.durationSec)} min</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </View>
          </Card>
        </>
      ) : null}

      {s.sites.length ? (
        <>
          <SectionTitle>{tr('Ulubione miejsca')}</SectionTitle>
          <Card style={{ gap: space.s }}>
            {s.sites.slice(0, 5).map((site, i) => (
              <Pressable key={site.label} style={({ pressed }) => [styles.siteRow, pressed && { opacity: 0.7 }]} onPress={() => openLogbook({ site: site.label })} hitSlop={4}>
                <Text style={styles.rank}>{i + 1}</Text>
                <Text style={styles.siteName} numberOfLines={1}>
                  {site.label}
                </Text>
                <Text style={styles.siteCount}>{site.value}×</Text>
                <Ionicons name="chevron-forward" size={14} color={colors.muted} />
              </Pressable>
            ))}
          </Card>
        </>
      ) : null}

      <SectionTitle right={<HelpIcon topic="profile" />}>{tr('Wynurzanie')}</SectionTitle>
      <Card onPress={() => router.push('/stats')}>
        <View style={styles.tiles}>
          <Tile
            value={`${Math.round((s.withAlarm / s.total) * 100)}%`}
            label={tr('z alarmem')}
            tone={s.withAlarm ? colors.dive : colors.accent}
            onPress={s.withAlarm ? () => openLogbook({ mark: 'alarm' }) : undefined}
          />
          <Tile
            value={`${s.last10Fast}/${s.last10Count}`}
            label={tr('ostatnie z problemem')}
            tone={s.last10Fast ? colors.dive : colors.accent}
            onPress={s.last10Fast ? () => openLogbook({ mark: 'alarm' }) : undefined}
          />
          {s.deepest ? <Tile value={s.deepest.maxDepth?.toFixed(1) ?? '–'} unit="m" label={tr('rekord głęb.')} onPress={() => router.push(`/dive/${s.deepest!.id}`)} /> : null}
          {s.longest ? <Tile value={formatMinutes(s.longest.durationSec)} unit="min" label={tr('najdłuższe')} onPress={() => router.push(`/dive/${s.longest!.id}`)} /> : null}
        </View>
        <Text style={[styles.muted, { marginTop: space.s }]}>{tr('Fioletowe to zdarzenia z nurkowania (alarmy, za szybkie wynurzanie): informacja, nie coś do naprawy.')}</Text>
      </Card>

      <Button title={tr('Wszystkie statystyki')} icon="stats-chart-outline" variant="secondary" onPress={() => router.push('/stats')} />
    </>
  );
}

/** Things that need the user's decision, kept apart from dive events (ascent alarms are just information). */
function TodoCard({ conflicts, duplicates }: { conflicts: { count: number; firstId: number | null } | null; duplicates: number }) {
  const items: { icon: ComponentProps<typeof Ionicons>['name']; text: string; hint: string; go: () => void }[] = [];
  if (conflicts?.count)
    items.push({
      icon: 'time-outline',
      text: tr('{count} {plural} dwie różne godziny', { count: conflicts.count, plural: plural(conflicts.count, 'nurkowanie ma', 'nurkowania mają', 'nurkowań ma') }),
      hint: tr('Zegarek i telefon się różnią: wybierz prawdziwą'),
      go: () => router.push(`/dive/${conflicts.firstId}`),
    });
  if (duplicates)
    items.push({
      icon: 'copy-outline',
      text: tr('Potencjalne duplikaty: {duplicates}', { duplicates }),
      hint: tr('To samo nurkowanie zapisane dwa razy?'),
      go: () => router.push('/duplicates'),
    });
  if (!items.length) return null;
  return (
    <Card style={styles.todo}>
      <View style={styles.todoHead}>
        <Ionicons name="construct-outline" size={16} color={colors.warning} />
        <Text style={styles.todoTitle}>{tr('Do zrobienia')}</Text>
      </View>
      {items.map((it) => (
        <Pressable key={it.icon} onPress={it.go} style={styles.todoRow}>
          <Ionicons name={it.icon} size={20} color={colors.warning} />
          <View style={{ flex: 1 }}>
            <Text style={styles.gpsTitle}>{it.text}</Text>
            <Text style={styles.muted}>{it.hint}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.muted} />
        </Pressable>
      ))}
    </Card>
  );
}

function SavePositionButton() {
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const r = await saveBoatPosition();
      if (!r) Alert.alert(tr('Brak GPS'), tr('Włącz lokalizację i zezwól aplikacji na dostęp do niej.'));
      else {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        Alert.alert(tr('Pozycja zapisana'), r.matched ? tr('Przypisana do {matched} nurk.', { matched: r.matched }) : tr('Nurkowania z ±3 godzin dostaną ją przy zgrywaniu.'));
      }
    } finally {
      setBusy(false);
    }
  };
  return <Button title={tr('Zapisz pozycję nurkowania (na łodzi)')} icon="navigate" variant="secondary" onPress={save} loading={busy} />;
}

function Tile({
  icon,
  value,
  unit,
  label,
  tone,
  onPress,
}: {
  icon?: ComponentProps<typeof Ionicons>['name'];
  value: string;
  unit?: string;
  label: string;
  tone?: string;
  /** Tile leads to the dives behind the number. */
  onPress?: () => void;
}) {
  return (
    <Pressable style={({ pressed }) => [styles.tile, pressed && onPress && { opacity: 0.7 }]} onPress={onPress} disabled={!onPress} hitSlop={2}>
      <View style={styles.tileTop}>
        {icon ? <Ionicons name={icon} size={14} color={colors.muted} /> : null}
        <Text style={[styles.tileValue, tone ? { color: tone } : null]} numberOfLines={1} adjustsFontSizeToFit>
          {value}
          {unit ? <Text style={styles.tileUnit}> {unit}</Text> : null}
        </Text>
      </View>
      <Text style={styles.tileLabel} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.l, paddingBottom: 48, gap: space.m },
  crash: { borderColor: colors.error },
  crashTitle: { color: colors.error, fontWeight: '700', fontSize: 15 },
  crashText: { color: colors.text, fontSize: 13, marginTop: 4 },
  hero: { backgroundColor: colors.surfaceAlt, paddingVertical: space.l },
  heroNumber: { color: colors.accent, fontSize: 56, fontWeight: '800', lineHeight: 60 },
  heroLabel: { color: colors.text, fontSize: 15, marginBottom: space.m },
  tiles: { flexDirection: 'row', gap: space.s, marginTop: space.s },
  tile: { flex: 1, backgroundColor: colors.background, borderRadius: 10, paddingVertical: space.s, paddingHorizontal: space.s },
  tileTop: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  tileValue: { color: colors.text, fontSize: 18, fontWeight: '700', flexShrink: 1 },
  tileUnit: { color: colors.muted, fontSize: 12, fontWeight: '400' },
  tileLabel: { color: colors.muted, fontSize: 11, marginTop: 2 },
  tripTitle: { color: colors.text, fontSize: 17, fontWeight: '700' },
  muted: { color: colors.muted, fontSize: 13, marginTop: 2 },
  lastRow: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  lastStats: { alignItems: 'flex-end' },
  lastValue: { color: colors.accent, fontSize: 18, fontWeight: '700' },
  countries: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  country: {
    width: '48.5%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: space.s,
  },
  flag: { fontSize: 26 },
  countryName: { color: colors.text, fontSize: 14, fontWeight: '600' },
  countryMeta: { color: colors.muted, fontSize: 12 },
  link: { color: colors.accent, fontSize: 14, fontWeight: '600' },
  worldCard: { padding: space.s },
  expand: {
    position: 'absolute',
    right: space.xs,
    bottom: space.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.overlay,
    borderRadius: radius.s,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  expandText: { color: colors.text, fontSize: 12, fontWeight: '600' },
  worldRow: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: space.xs, paddingTop: space.s },
  worldText: { flex: 1, color: colors.text, fontSize: 14, fontWeight: '600' },
  hint: { color: colors.muted, fontSize: 12 },
  todo: { borderColor: colors.warning, gap: space.m },
  todoHead: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  todoTitle: { color: colors.warning, fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  todoRow: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  gpsTitle: { color: colors.text, fontSize: 15, fontWeight: '700' },
  siteRow: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  rank: { color: colors.muted, width: 16, fontWeight: '700' },
  siteName: { color: colors.text, fontSize: 15, flex: 1 },
  siteCount: { color: colors.accent, fontSize: 15, fontWeight: '700' },
});
