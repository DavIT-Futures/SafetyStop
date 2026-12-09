import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { BarChart } from '@/components/BarChart';
import { Card, Empty, SectionTitle, Segmented, Stat } from '@/components/ui';
import { MapPoint, STEPS, ViewBox, WorldMap } from '@/components/WorldMap';
import { countryName } from '@/data/catalog';
import { statsDives } from '@/db/database';
import { useQuery } from '@/db/store';
import { flag } from '@/dive/stats';
import { continentName, depthBars, durationBars, monthBars, tempBars, worldStats, yearBars } from '@/dive/world';
import { plural, tr } from '@/i18n';
import { CONTINENTS, COUNTRY_TOTAL, project, world, worldCountry } from '@/map/world';
import { colors, radius, space } from '@/theme';

type Selection = { kind: 'country'; cc: string } | { kind: 'point'; point: MapPoint } | null;

/** Box around everything I dived in one continent, with the map's proportions. */
function regionView(continent: string, points: (MapPoint & { cc: string | null })[], visited: Map<string, number>): ViewBox | null {
  const w = world();
  const xy: [number, number][] = [];
  for (const p of points) if (worldCountry(p.cc)?.ct === continent) xy.push(project(p.lat, p.lon));
  for (const cc of visited.keys()) {
    const c = worldCountry(cc);
    if (c?.ct === continent) xy.push([c.x, c.y]);
  }
  if (!xy.length) return null;
  const xs = xy.map((p) => p[0]);
  const ys = xy.map((p) => p[1]);
  const pad = 40;
  let x0 = Math.min(...xs) - pad;
  let x1 = Math.max(...xs) + pad;
  let y0 = Math.min(...ys) - pad;
  let y1 = Math.max(...ys) + pad;
  const aspect = w.w / w.h;
  const minW = 180;
  if (x1 - x0 < minW) [x0, x1] = [(x0 + x1) / 2 - minW / 2, (x0 + x1) / 2 + minW / 2];
  if ((x1 - x0) / (y1 - y0) > aspect) {
    const h = (x1 - x0) / aspect;
    [y0, y1] = [(y0 + y1) / 2 - h / 2, (y0 + y1) / 2 + h / 2];
  } else {
    const ww = (y1 - y0) * aspect;
    [x0, x1] = [(x0 + x1) / 2 - ww / 2, (x0 + x1) / 2 + ww / 2];
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

const divesText = (n: number) => `${n} ${plural(n, 'nurkowanie', 'nurkowania', 'nurkowań')}`;

/** "Mój świat": world map of where I dived and charts of how. */
export default function WorldScreen() {
  const dives = useQuery(statsDives);
  const [region, setRegion] = useState<string>('world');
  const [selection, setSelection] = useState<Selection>(null);
  const [period, setPeriod] = useState<'months' | 'years'>('months');

  const data = useMemo(() => {
    const all = dives.data ?? [];
    return {
      w: worldStats(all),
      months: monthBars(all),
      years: yearBars(all),
      depth: depthBars(all),
      duration: durationBars(all),
      temp: tempBars(all),
    };
  }, [dives.data]);
  const { w } = data;

  const regions = CONTINENTS.filter((c) => w.continents.has(c));
  const view = useMemo(() => (region === 'world' ? null : regionView(region, w.points, w.visited)), [region, w.points, w.visited]);

  if (dives.data && !dives.data.length) {
    return (
      <View style={styles.screen}>
        <Empty icon="earth-outline" title={tr('Brak nurkowań')} text={tr('Zgraj nurkowania z komputera nurkowego, a tutaj pojawią się Twoje statystyki, kraje i wyjazdy.')} />
      </View>
    );
  }

  const selCc = selection?.kind === 'country' ? selection.cc : null;
  const pickCountry = (cc: string) => {
    Haptics.selectionAsync().catch(() => {});
    setSelection(selCc === cc ? null : { kind: 'country', cc });
  };
  const pickPoint = (point: MapPoint) => {
    Haptics.selectionAsync().catch(() => {});
    setSelection({ kind: 'point', point });
  };
  const pctWorld = Math.round((w.visited.size / COUNTRY_TOTAL) * 1000) / 10;
  const placesInCountry = (cc: string) => w.points.filter((p) => p.cc === cc).length;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.tiles}>
        <Stat label={plural(w.visited.size, 'kraj', 'kraje', 'krajów')} value={String(w.visited.size)} />
        <Stat label={tr('kontynenty z 6')} value={String(w.continents.size)} />
        <Stat label={tr('miejsc na mapie')} value={String(w.points.length)} />
        <Stat label={tr('świata')} value={`${pctWorld}`} unit="%" />
      </View>

      <View style={styles.mapCard}>
        <WorldMap
          visited={w.visited}
          points={w.points}
          view={view}
          selected={selCc}
          onSelectCountry={pickCountry}
          onSelectPoint={pickPoint}
        />
        <View style={styles.legend}>
          {STEPS.map((s, i) => (
            <View key={s.from} style={styles.legendItem}>
              <View style={[styles.swatch, { backgroundColor: s.color() }]} />
              <Text style={styles.legendText}>{STEPS[i + 1] ? `${s.from}–${STEPS[i + 1].from - 1}` : `${s.from}+`}</Text>
            </View>
          ))}
          <Text style={styles.legendText}>{tr('nurkowań')}</Text>
          <View style={{ flex: 1 }} />
          <View style={styles.legendItem}>
            <View style={styles.dot} />
            <Text style={styles.legendText}>{tr('miejsce')}</Text>
          </View>
        </View>
      </View>

      {regions.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {['world', ...regions].map((r) => (
            <Pressable
              key={r}
              onPress={() => {
                setRegion(r);
                setSelection(null);
              }}
              style={[styles.chip, region === r && styles.chipOn]}
            >
              <Text style={[styles.chipText, region === r && styles.chipTextOn]}>{r === 'world' ? tr('Świat') : `${continentName(r)} · ${w.continents.get(r)}`}</Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      <Card>
        {selection?.kind === 'country' ? (
          <View style={styles.selRow}>
            <Text style={styles.selFlag}>{flag(selection.cc)}</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.selTitle}>{countryName(selection.cc) ?? selection.cc}</Text>
              <Text style={styles.muted}>
                {divesText(w.visited.get(selection.cc) ?? 0)}
                {placesInCountry(selection.cc) ? ` · ${placesInCountry(selection.cc)} ${plural(placesInCountry(selection.cc), 'miejsce', 'miejsca', 'miejsc')}` : ''}
              </Text>
            </View>
          </View>
        ) : selection?.kind === 'point' ? (
          <View style={styles.selRow}>
            <Ionicons name="location" size={26} color={colors.accent} />
            <View style={{ flex: 1 }}>
              <Text style={styles.selTitle}>{selection.point.label}</Text>
              <Text style={styles.muted}>{divesText(selection.point.dives)}</Text>
            </View>
          </View>
        ) : (
          <View style={styles.selRow}>
            <Ionicons name="hand-left-outline" size={22} color={colors.muted} />
            <Text style={[styles.muted, { flex: 1 }]}>{tr('Stuknij kraj albo punkt na mapie, żeby zobaczyć szczegóły.')}</Text>
          </View>
        )}
      </Card>

      <SectionTitle
        right={
          <Segmented
            value={period}
            onChange={setPeriod}
            style={styles.period}
            options={[
              { value: 'months', label: tr('12 mies.') },
              { value: 'years', label: tr('Lata') },
            ]}
          />
        }
      >
        {tr('Nurkowania w czasie')}
      </SectionTitle>
      <Card>
        <BarChart
          key={period}
          bars={period === 'months' ? data.months : data.years}
          unit={divesText}
          summary={tr('Stuknij słupek, żeby zobaczyć liczbę.')}
        />
      </Card>

      <SectionTitle>{tr('Maksymalna głębokość (m)')}</SectionTitle>
      <Card>
        <BarChart bars={data.depth} unit={divesText} summary={tr('Ile nurkowań w każdym przedziale głębokości.')} />
      </Card>

      <SectionTitle>{tr('Długość nurkowania (min)')}</SectionTitle>
      <Card>
        <BarChart bars={data.duration} unit={divesText} />
      </Card>

      {data.temp.length ? (
        <>
          <SectionTitle>{tr('Temperatura wody')}</SectionTitle>
          <Card>
            <BarChart bars={data.temp} unit={divesText} summary={tr('Najniższa temperatura w czasie nurkowania.')} />
          </Card>
        </>
      ) : null}

      <Text style={styles.credit}>{tr('Granice krajów: Natural Earth (domena publiczna).')}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.l, paddingBottom: 48, gap: space.s },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: space.s },
  mapCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.l,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.s,
    overflow: 'hidden',
  },
  legend: { flexDirection: 'row', alignItems: 'center', gap: space.s, paddingHorizontal: space.xs, paddingTop: space.s, flexWrap: 'wrap' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  swatch: { width: 12, height: 12, borderRadius: 3 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent, borderWidth: 1.5, borderColor: colors.surface },
  legendText: { color: colors.muted, fontSize: 12 },
  chips: { gap: space.s, paddingVertical: space.xs },
  chip: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { color: colors.text, fontSize: 13, fontWeight: '600' },
  chipTextOn: { color: colors.onAccent },
  selRow: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 40 },
  selFlag: { fontSize: 30 },
  selTitle: { color: colors.text, fontSize: 17, fontWeight: '700' },
  muted: { color: colors.muted, fontSize: 14 },
  period: { minWidth: 160 },
  credit: { color: colors.muted, fontSize: 11, textAlign: 'center', marginTop: space.m },
});
