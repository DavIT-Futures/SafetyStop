import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Card, Empty, SectionTitle, Stat } from '@/components/ui';
import { countryName } from '@/data/catalog';
import { StatsDive, statsDives } from '@/db/database';
import { useQuery } from '@/db/store';
import { formatDate, formatHours } from '@/dive/summary';
import { colors, space } from '@/theme';

type Bar = { label: string; value: number; detail?: string };

function countryOf(d: StatsDive): string | null {
  if (d.siteCountry) return countryName(d.siteCountry) ?? d.siteCountry;
  if (d.siteRegion) return d.siteRegion.split(',').pop()?.trim() || null;
  return null;
}

function computeStats(dives: StatsDive[]) {
  const total = dives.length;
  const totalSec = dives.reduce((n, d) => n + (d.durationSec ?? 0), 0);
  const depths = dives.map((d) => d.maxDepth).filter((x): x is number => x !== null);
  const days = new Set(dives.map((d) => d.datetime?.slice(0, 10)).filter(Boolean)).size;

  const byYear = new Map<string, { n: number; sec: number }>();
  const byCountry = new Map<string, number>();
  const bySite = new Map<string, number>();
  for (const d of dives) {
    const y = d.datetime?.slice(0, 4) ?? '?';
    const e = byYear.get(y) ?? { n: 0, sec: 0 };
    e.n++;
    e.sec += d.durationSec ?? 0;
    byYear.set(y, e);
    const c = countryOf(d);
    if (c) byCountry.set(c, (byCountry.get(c) ?? 0) + 1);
    if (d.siteName) bySite.set(d.siteName, (bySite.get(d.siteName) ?? 0) + 1);
  }

  const pick = (cmp: (a: StatsDive, b: StatsDive) => number, filter: (d: StatsDive) => boolean) =>
    dives.filter(filter).sort(cmp)[0] ?? null;

  const withAlarm = dives.filter((d) => d.ascentWarnings > 0).length;
  const withFast = dives.filter((d) => d.fastAscents > 0).length;
  const last10 = dives.slice(-10);
  const last10Fast = last10.filter((d) => d.fastAscents > 0 || d.ascentWarnings > 0).length;

  return {
    total,
    totalSec,
    days,
    avgDepth: depths.length ? depths.reduce((a, b) => a + b, 0) / depths.length : null,
    avgMin: total ? totalSec / total / 60 : null,
    nitrox: dives.filter((d) => (d.o2 ?? 21) > 21.5).length,
    years: [...byYear.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([label, e]) => ({ label, value: e.n, detail: formatHours(e.sec) })),
    countries: [...byCountry.entries()].sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value })),
    sites: [...bySite.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([label, value]) => ({ label, value })),
    unassigned: dives.filter((d) => !d.siteId).length,
    deepest: pick((a, b) => (b.maxDepth ?? 0) - (a.maxDepth ?? 0), (d) => d.maxDepth !== null),
    longest: pick((a, b) => (b.durationSec ?? 0) - (a.durationSec ?? 0), (d) => d.durationSec !== null),
    coldest: pick((a, b) => (a.tempMin ?? 99) - (b.tempMin ?? 99), (d) => d.tempMin !== null),
    warmest: pick((a, b) => (b.tempMin ?? -99) - (a.tempMin ?? -99), (d) => d.tempMin !== null),
    fastest: pick((a, b) => (b.maxAscentRate ?? 0) - (a.maxAscentRate ?? 0), (d) => d.maxAscentRate !== null),
    withAlarm,
    withFast,
    last10Fast,
    last10Count: last10.length,
  };
}

export default function StatsScreen() {
  const dives = useQuery(statsDives);
  const s = useMemo(() => (dives.data ? computeStats(dives.data) : null), [dives.data]);

  if (!s) return <View style={styles.screen} />;
  if (s.total === 0) {
    return (
      <View style={styles.screen}>
        <Empty icon="stats-chart-outline" title="Brak nurkowań" text="Statystyki pojawią się po zgraniu nurkowań." />
      </View>
    );
  }

  const pct = (n: number) => `${Math.round((n / s.total) * 100)}%`;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Card>
        <View style={styles.stats}>
          <Stat label="nurkowań" value={String(s.total)} />
          <Stat label="pod wodą" value={formatHours(s.totalSec)} />
          <Stat label="dni nurkowych" value={String(s.days)} />
          <Stat label="średnia głęb." value={s.avgDepth?.toFixed(1) ?? '–'} unit="m" />
          <Stat label="średni czas" value={s.avgMin ? String(Math.round(s.avgMin)) : '–'} unit="min" />
          <Stat label="na nitroksie" value={String(s.nitrox)} />
        </View>
      </Card>

      <SectionTitle>Rekordy</SectionTitle>
      <View style={styles.group}>
        <Record label="Najgłębsze" dive={s.deepest} value={(d) => `${d.maxDepth?.toFixed(1)} m`} />
        <Record label="Najdłuższe" dive={s.longest} value={(d) => `${Math.round((d.durationSec ?? 0) / 60)} min`} />
        <Record label="Najzimniejsze" dive={s.coldest} value={(d) => `${d.tempMin?.toFixed(0)}°C`} />
        <Record label="Najcieplejsze" dive={s.warmest} value={(d) => `${d.tempMin?.toFixed(0)}°C`} />
        <Record label="Najszybsze wynurzanie" dive={s.fastest} value={(d) => `${d.maxAscentRate?.toFixed(1)} m/min`} />
      </View>

      <SectionTitle>Wynurzanie</SectionTitle>
      <Card>
        <View style={styles.stats}>
          <Stat label="z alarmem komputera" value={pct(s.withAlarm)} tone={s.withAlarm ? 'warning' : undefined} />
          <Stat label="za szybkie (profil)" value={pct(s.withFast)} tone={s.withFast ? 'warning' : undefined} />
          <Stat
            label={`ostatnie ${s.last10Count}: z problemem`}
            value={String(s.last10Fast)}
            tone={s.last10Fast ? 'warning' : undefined}
          />
        </View>
        <Text style={styles.hint}>Porównaj ostatnie nurkowania z całością, żeby zobaczyć, czy wynurzasz się spokojniej.</Text>
      </Card>

      <SectionTitle>Lata</SectionTitle>
      <Bars items={s.years} />

      {s.countries.length ? (
        <>
          <SectionTitle>Kraje</SectionTitle>
          <Bars items={s.countries} />
        </>
      ) : null}

      <SectionTitle>Najczęstsze miejsca</SectionTitle>
      {s.sites.length ? <Bars items={s.sites} /> : null}
      {s.unassigned ? (
        <Text style={styles.hint}>
          {s.unassigned} nurk. bez przypisanego miejsca: kraje i miejsca liczą się po ich przypisaniu.
        </Text>
      ) : null}
    </ScrollView>
  );
}

function Record({ label, dive, value }: { label: string; dive: StatsDive | null; value: (d: StatsDive) => string }) {
  if (!dive) return null;
  return (
    <Pressable style={({ pressed }) => [styles.record, pressed && { opacity: 0.7 }]} onPress={() => router.push(`/dive/${dive.id}`)}>
      <View style={{ flex: 1 }}>
        <Text style={styles.recordLabel}>{label}</Text>
        <Text style={styles.recordMeta}>
          {[dive.siteName, formatDate(dive.datetime)].filter(Boolean).join(' · ')}
        </Text>
      </View>
      <Text style={styles.recordValue}>{value(dive)}</Text>
    </Pressable>
  );
}

function Bars({ items }: { items: Bar[] }) {
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <Card style={{ gap: space.s }}>
      {items.map((i) => (
        <View key={i.label}>
          <View style={styles.barHead}>
            <Text style={styles.barLabel} numberOfLines={1}>
              {i.label}
            </Text>
            <Text style={styles.barValue}>
              {i.value}
              {i.detail ? <Text style={styles.barDetail}> · {i.detail}</Text> : null}
            </Text>
          </View>
          <View style={styles.barTrack}>
            <View style={[styles.barFill, { width: `${(i.value / max) * 100}%` }]} />
          </View>
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.l, paddingBottom: 48 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  hint: { color: colors.muted, fontSize: 12, marginTop: space.s },
  group: { borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: colors.border },
  record: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: space.m,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  recordLabel: { color: colors.text, fontSize: 15, fontWeight: '600' },
  recordMeta: { color: colors.muted, fontSize: 12, marginTop: 2 },
  recordValue: { color: colors.accent, fontSize: 17, fontWeight: '700' },
  barHead: { flexDirection: 'row', justifyContent: 'space-between', gap: space.s },
  barLabel: { color: colors.text, fontSize: 14, flex: 1 },
  barValue: { color: colors.text, fontSize: 14, fontWeight: '700' },
  barDetail: { color: colors.muted, fontWeight: '400' },
  barTrack: { height: 6, backgroundColor: colors.surfaceAlt, borderRadius: 3, marginTop: 4, overflow: 'hidden' },
  barFill: { height: 6, backgroundColor: colors.accent, borderRadius: 3 },
});
