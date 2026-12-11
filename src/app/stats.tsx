import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { openLogbook } from '@/components/FilterBar';
import { HelpIcon } from '@/components/HelpIcon';
import { Card, Empty, SectionTitle, Stat } from '@/components/ui';
import { StatsDive, statsDives } from '@/db/database';
import { useQuery } from '@/db/store';
import { Bar, computeStats } from '@/dive/stats';
import { formatDate, formatHours } from '@/dive/summary';
import { colors, space } from '@/theme';

import { tr } from '@/i18n';

export default function StatsScreen() {
  const dives = useQuery(statsDives);
  const s = useMemo(() => (dives.data ? computeStats(dives.data) : null), [dives.data]);

  if (!s) return <View style={styles.screen} />;
  if (s.total === 0) {
    return (
      <View style={styles.screen}>
        <Empty icon="stats-chart-outline" title={tr('Brak nurkowań')} text={tr('Statystyki pojawią się po zgraniu nurkowań.')} />
      </View>
    );
  }

  const pct = (n: number) => `${Math.round((n / s.total) * 100)}%`;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Card>
        <View style={styles.stats}>
          <Stat label={tr('nurkowań')} value={String(s.total)} />
          <Stat label={tr('pod wodą')} value={formatHours(s.totalSec)} />
          <Stat label={tr('dni nurkowych')} value={String(s.days)} />
          <Stat label={tr('średnia głęb.')} value={s.avgDepth?.toFixed(1) ?? '–'} unit="m" />
          <Stat label={tr('średni czas')} value={s.avgMin ? String(Math.round(s.avgMin)) : '–'} unit="min" />
          <Stat label={tr('na nitroksie')} value={String(s.nitrox)} />
        </View>
      </Card>

      <SectionTitle>{tr('Rekordy')}</SectionTitle>
      <View style={styles.group}>
        <Record label={tr('Najgłębsze')} dive={s.deepest} value={(d) => `${d.maxDepth?.toFixed(1)} m`} />
        <Record label={tr('Najdłuższe')} dive={s.longest} value={(d) => `${Math.round((d.durationSec ?? 0) / 60)} min`} />
        <Record label={tr('Najzimniejsze')} dive={s.coldest} value={(d) => `${d.tempMin?.toFixed(0)}°C`} />
        <Record label={tr('Najcieplejsze')} dive={s.warmest} value={(d) => `${d.tempMin?.toFixed(0)}°C`} />
        <Record label={tr('Najszybsze wynurzanie')} dive={s.fastest} value={(d) => `${d.maxAscentRate?.toFixed(1)} m/min`} />
      </View>

      <SectionTitle right={<HelpIcon topic="profile" />}>{tr('Wynurzanie')}</SectionTitle>
      <Card>
        <View style={styles.stats}>
          <Stat label={tr('z alarmem komputera')} value={pct(s.withAlarm)} tone={s.withAlarm ? 'dive' : undefined} />
          <Stat label={tr('za szybkie (profil)')} value={pct(s.withFast)} tone={s.withFast ? 'dive' : undefined} />
          <Stat
            label={tr('ostatnie {last10Count}: z problemem', { last10Count: s.last10Count })}
            value={String(s.last10Fast)}
            tone={s.last10Fast ? 'dive' : undefined}
          />
        </View>
        <Text style={styles.hint}>{tr('Porównaj ostatnie nurkowania z całością, żeby zobaczyć, czy wynurzasz się spokojniej.')}</Text>
      </Card>

      <SectionTitle>{tr('Lata')}</SectionTitle>
      <Bars items={s.years} onOpen={(i) => i.label !== '?' && openLogbook({ year: i.label })} />

      {s.countries.length ? (
        <>
          <SectionTitle right={<HelpIcon topic="world" />}>{tr('Kraje')}</SectionTitle>
          <Bars items={s.countryBars} onOpen={(_, n) => openLogbook({ country: s.countries[n].cc ?? s.countries[n].name })} />
        </>
      ) : null}

      <SectionTitle>{tr('Najczęstsze miejsca')}</SectionTitle>
      {s.sites.length ? <Bars items={s.sites} onOpen={(i) => openLogbook({ site: i.label })} /> : null}
      {s.unassigned ? (
        <Text style={styles.hint}>{tr('{unassigned} nurk. bez przypisanego miejsca: kraje i miejsca liczą się po ich przypisaniu.', { unassigned: s.unassigned })}</Text>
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

function Bars({ items, onOpen }: { items: Bar[]; /** Tap a row: its dives in the Logbook. */ onOpen?: (item: Bar, index: number) => void }) {
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <Card style={{ gap: space.s }}>
      {items.map((i, n) => (
        <Pressable key={i.label} onPress={onOpen ? () => onOpen(i, n) : undefined} disabled={!onOpen} style={({ pressed }) => pressed && { opacity: 0.6 }}>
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
        </Pressable>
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
