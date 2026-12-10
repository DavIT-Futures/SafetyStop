import * as Haptics from 'expo-haptics';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { GestureResponderEvent, LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import { Ionicons } from '@expo/vector-icons';
import { getDive } from '@/db/database';
import { useQuery } from '@/db/store';
import { analyzeDive, ascentLimit } from '@/dive/analysis';
import { confirmRestore, confirmTrash } from '@/dive/restore';
import { colors, radius, space } from '@/theme';
import type { RawDive, RawEvent } from '@modules/dive-computer';

import { HelpIcon } from '@/components/HelpIcon';
import { tr } from '@/i18n';

/** One moment of the dive with every value the computer logged (carried forward when it logs some less often). */
type Moment = {
  t: number;
  depth: number;
  rate: number;
  temp?: number;
  pressure?: number;
  ndl?: number;
  deco?: { type: string; time: number; depth: number; tts: number };
  ppo2?: number;
  cns?: number;
  gasmix?: number;
};

type SeriesKey = 'temp' | 'rate' | 'pressure';

const PAD = { left: 38, right: 12, top: 12, bottom: 26 };
const MIN_SPAN = 30;

function niceStep(range: number, target: number): number {
  const raw = range / target;
  const steps = [0.5, 1, 2, 5, 10, 15, 20, 30, 60];
  return steps.find((s) => s >= raw) ?? Math.ceil(raw);
}

function mmss(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Wall-clock time of a moment ("10:23:15") from the dive's local start time. */
function clockAt(datetime: string | null | undefined, t: number): string | null {
  const m = datetime?.match(/T(\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  const total = (Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3] ?? 0) + Math.round(t)) % 86400;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(Math.floor(total / 3600))}:${p(Math.floor((total % 3600) / 60))}:${p(total % 60)}`;
}

function buildMoments(raw: RawDive, rates: number[]): Moment[] {
  const out: Moment[] = [];
  const last: Omit<Moment, 't' | 'depth' | 'rate'> = {};
  for (const s of raw.samples) {
    if (s.temp !== undefined) last.temp = s.temp;
    if (s.pressure0 !== undefined) last.pressure = s.pressure0;
    if (s.ndl !== undefined) last.ndl = s.ndl;
    if (s.deco !== undefined) last.deco = s.deco;
    if (s.ppo2 !== undefined) last.ppo2 = s.ppo2;
    if (s.cns !== undefined) last.cns = s.cns;
    if (s.gasmix !== undefined) last.gasmix = s.gasmix;
    if (s.depth === undefined) continue;
    out.push({ t: s.t, depth: s.depth, rate: rates[out.length] ?? 0, ...last });
  }
  return out;
}

function nearestIndex(ms: Moment[], t: number): number {
  let lo = 0;
  let hi = ms.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (ms[mid].t < t) lo = mid;
    else hi = mid;
  }
  return Math.abs(ms[lo].t - t) <= Math.abs(ms[hi].t - t) ? lo : hi;
}

function eventLabel(e: RawEvent): string {
  switch (e.type) {
    case 'ascent':
      return tr('alarm prędkości wynurzania');
    case 'safetystop':
    case 'safetystop_voluntary':
    case 'safetystop_mandatory':
      return tr('przystanek bezpieczeństwa');
    case 'decostop':
      return tr('przystanek dekompresyjny');
    case 'violation':
      return tr('naruszenie limitu');
    default:
      return e.type;
  }
}

export default function ProfileAnalysisScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: dive } = useQuery(() => getDive(Number(id)), [id]);
  const data = useMemo(() => {
    if (!dive) return null;
    const analysis = analyzeDive(dive.raw);
    const moments = buildMoments(dive.raw, analysis.rates);
    if (moments.length < 2) return null;
    const has = {
      temp: moments.some((m) => m.temp !== undefined),
      pressure: moments.some((m) => m.pressure !== undefined),
      rate: true,
    };
    let deepest = 0;
    moments.forEach((m, i) => {
      if (m.depth > moments[deepest].depth) deepest = i;
    });
    return { analysis, moments, has, deepest, tEnd: moments[moments.length - 1].t, events: dive.raw.events };
  }, [dive]);

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          title: dive ? (dive.deletedAt ? tr('Nurkowanie w koszu') : tr('Profil #{number}', { number: dive.number })) : tr('Analiza profilu'),
          headerRight: () => (
            <View style={styles.headerIcons}>
              {!dive ? null : dive.deletedAt ? (
                <Pressable onPress={() => void confirmRestore(dive.id)} hitSlop={12} accessibilityLabel={tr('Przywróć')}>
                  <Ionicons name="arrow-undo-outline" size={22} color={colors.accent} />
                </Pressable>
              ) : (
                <Pressable onPress={() => confirmTrash(dive.id, () => router.back())} hitSlop={12} accessibilityLabel={tr('Przenieś do kosza')}>
                  <Ionicons name="trash-outline" size={22} color={colors.muted} />
                </Pressable>
              )}
              <HelpIcon topic="profile" size={22} />
            </View>
          ),
        }}
      />
      {data ? (
        <Analysis key={dive!.id} data={data} datetime={dive!.datetime} gasmixes={dive!.raw.gasmixes} />
      ) : (
        <Text style={styles.empty}>{dive ? tr('Brak profilu') : ''}</Text>
      )}
    </View>
  );
}

type Data = {
  moments: Moment[];
  has: Record<SeriesKey, boolean>;
  deepest: number;
  tEnd: number;
  events: RawEvent[];
  analysis: ReturnType<typeof analyzeDive>;
};

function Analysis({ data, datetime, gasmixes }: { data: Data; datetime: string | null; gasmixes: RawDive['gasmixes'] }) {
  const { moments, has, tEnd } = data;
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<[number, number]>([0, tEnd]);
  const [cursor, setCursor] = useState(data.deepest);
  const [series, setSeries] = useState<Record<SeriesKey, boolean>>({ temp: has.temp, rate: false, pressure: has.pressure });

  // Touch state that lives between move events (not needed for rendering).
  const touch = useRef({ offsetX: 0, pinch: null as null | { dist: number; mid: number; view: [number, number] } });

  const plotW = Math.max(1, size.w - PAD.left - PAD.right);
  const plotH = Math.max(1, size.h - PAD.top - PAD.bottom);

  const handleTouch = (e: GestureResponderEvent, first: boolean) => {
    const st = touch.current;
    if (first) st.offsetX = e.nativeEvent.pageX - e.nativeEvent.locationX;
    const touches = e.nativeEvent.touches;
    if (touches.length >= 2) {
      const [a, b] = [touches[0], touches[1]];
      const dist = Math.max(10, Math.abs(a.pageX - b.pageX));
      const mid = (a.pageX + b.pageX) / 2 - st.offsetX;
      if (!st.pinch) {
        st.pinch = { dist, mid, view };
        return;
      }
      const p = st.pinch;
      const span0 = p.view[1] - p.view[0];
      const span = Math.min(tEnd, Math.max(MIN_SPAN, (span0 * p.dist) / dist));
      const anchor = p.view[0] + ((p.mid - PAD.left) / plotW) * span0;
      let start = anchor - ((mid - PAD.left) / plotW) * span;
      start = Math.min(Math.max(0, start), tEnd - span);
      setView([start, start + span]);
      return;
    }
    st.pinch = null;
    const x = (touches[0]?.pageX ?? e.nativeEvent.pageX) - st.offsetX;
    const f = Math.min(1, Math.max(0, (x - PAD.left) / plotW));
    setCursor(nearestIndex(moments, view[0] + f * (view[1] - view[0])));
    if (first) Haptics.selectionAsync().catch(() => {});
  };
  const endTouch = () => {
    touch.current.pinch = null;
  };

  const chart = useMemo(() => {
    if (size.w === 0) return null;
    const [t0, t1] = view;
    const first = Math.max(0, nearestIndex(moments, t0) - 1);
    const last = Math.min(moments.length - 1, nearestIndex(moments, t1) + 1);
    const visible = moments.slice(first, last + 1);
    const full = t0 <= 0 && t1 >= tEnd;

    const dMaxRaw = Math.max(...visible.map((m) => m.depth), 3);
    const dMinRaw = full ? 0 : Math.min(...visible.map((m) => m.depth));
    const dStep = niceStep(Math.max(1, dMaxRaw - dMinRaw), 5);
    const dMin = Math.max(0, Math.floor(dMinRaw / dStep) * dStep);
    const dMax = Math.max(dMin + dStep, Math.ceil(dMaxRaw / dStep) * dStep);

    const x = (t: number) => PAD.left + ((t - t0) / (t1 - t0)) * plotW;
    const y = (d: number) => PAD.top + ((d - dMin) / (dMax - dMin)) * plotH;

    const stride = Math.max(1, Math.floor(visible.length / (plotW * 2)));
    const sampled = visible.filter((_, i) => i % stride === 0 || i === visible.length - 1);
    const line = sampled.map((m, i) => `${i ? 'L' : 'M'}${x(m.t).toFixed(1)},${y(m.depth).toFixed(1)}`).join('');
    const area = `${line}L${x(sampled[sampled.length - 1].t).toFixed(1)},${PAD.top}L${x(sampled[0].t).toFixed(1)},${PAD.top}Z`;

    const fast = data.analysis.fastAscents
      .filter((s) => s.to >= t0 && s.from <= t1)
      .map((s) =>
        visible
          .filter((m) => m.t >= s.from && m.t <= s.to)
          .map((m, i) => `${i ? 'L' : 'M'}${x(m.t).toFixed(1)},${y(m.depth).toFixed(1)}`)
          .join(''),
      );

    // Extra series share the plot, each scaled to its own range in view.
    const scale = (key: SeriesKey) => {
      const vals = visible.map((m) => (key === 'rate' ? m.rate : m[key])).filter((v): v is number => v !== undefined);
      if (!vals.length) return null;
      let lo = Math.min(...vals);
      let hi = Math.max(...vals);
      if (key === 'rate') {
        hi = Math.max(hi, ascentLimit(0) * 1.5);
        lo = Math.min(lo, -hi);
      }
      if (hi - lo < 1) {
        hi += 0.5;
        lo -= 0.5;
      }
      const sy = (v: number) => PAD.top + plotH - ((v - lo) / (hi - lo)) * plotH;
      const path = sampled
        .map((m) => [m.t, key === 'rate' ? m.rate : m[key]] as const)
        .filter((p): p is readonly [number, number] => p[1] !== undefined)
        .map(([t, v], i) => `${i ? 'L' : 'M'}${x(t).toFixed(1)},${sy(v).toFixed(1)}`)
        .join('');
      return { path, sy, lo, hi };
    };
    const extra = {
      temp: series.temp && has.temp ? scale('temp') : null,
      rate: series.rate ? scale('rate') : null,
      pressure: series.pressure && has.pressure ? scale('pressure') : null,
    };

    const depthTicks: number[] = [];
    for (let d = dMin; d <= dMax + 1e-6; d += dStep) depthTicks.push(d);
    const tStep = niceStep((t1 - t0) / 60, 5) * 60;
    const timeTicks: number[] = [];
    for (let t = Math.ceil(t0 / tStep) * tStep; t <= t1; t += tStep) timeTicks.push(t);

    const events = data.events.filter((e) => e.t >= t0 && e.t <= t1).map((e) => ({ e, cx: x(e.t), cy: y(moments[nearestIndex(moments, e.t)].depth) }));

    return { x, y, line, area, fast, extra, depthTicks, timeTicks, dMin, dMax, events, tStep };
  }, [size.w, view, moments, tEnd, plotW, plotH, data, series, has]);

  const m = moments[cursor];
  const zoomed = view[0] > 0 || view[1] < tEnd;
  const zoomBy = (f: number) => {
    const span = Math.min(tEnd, Math.max(MIN_SPAN, (view[1] - view[0]) * f));
    const center = m.t;
    let start = center - span / 2;
    start = Math.min(Math.max(0, start), tEnd - span);
    setView([start, start + span]);
  };
  const step = (dir: number) => setCursor((c) => Math.min(moments.length - 1, Math.max(0, c + dir)));

  const limit = ascentLimit(m.depth);
  const rateTone = m.rate > limit + 0.5 ? colors.dive : colors.text;
  const clock = clockAt(datetime, m.t);
  const near = data.events.filter((e) => Math.abs(e.t - m.t) <= 5);
  const gas = m.gasmix !== undefined ? gasmixes[m.gasmix] : gasmixes[0];
  const decoText = m.deco
    ? m.deco.type === 'decostop'
      ? tr('{min} min na {depth} m', { min: Math.ceil(m.deco.time / 60), depth: m.deco.depth.toFixed(0) })
      : m.deco.type === 'ndl'
        ? `${Math.round(m.deco.time / 60)} min`
        : null
    : m.ndl !== undefined
      ? `${Math.round(m.ndl / 60)} min`
      : null;

  const readout: { label: string; value: string; unit?: string; color?: string }[] = [
    { label: tr('czas'), value: mmss(m.t), unit: 'min' },
    { label: tr('głębokość'), value: m.depth.toFixed(1), unit: 'm', color: colors.depth },
    {
      label: m.rate >= 0 ? tr('wynurzanie') : tr('zanurzanie'),
      value: Math.abs(m.rate).toFixed(1),
      unit: 'm/min',
      color: rateTone,
    },
  ];
  if (has.temp) readout.push({ label: tr('temperatura'), value: m.temp !== undefined ? m.temp.toFixed(1) : '–', unit: '°C', color: colors.temp });
  if (has.pressure) readout.push({ label: tr('butla'), value: m.pressure !== undefined ? m.pressure.toFixed(0) : '–', unit: 'bar', color: colors.info });
  if (decoText) readout.push({ label: m.deco?.type === 'decostop' ? tr('deko') : 'NDL', value: decoText, color: m.deco?.type === 'decostop' ? colors.error : undefined });
  if (m.deco && m.deco.tts > 0) readout.push({ label: 'TTS', value: `${Math.ceil(m.deco.tts / 60)}`, unit: 'min' });
  if (m.ppo2 !== undefined) readout.push({ label: 'ppO₂', value: m.ppo2.toFixed(2), unit: 'bar' });
  if (m.cns !== undefined) readout.push({ label: 'CNS', value: (m.cns <= 1 ? m.cns * 100 : m.cns).toFixed(0), unit: '%' });
  if (gas) readout.push({ label: tr('gaz'), value: gas.o2 > 21.5 ? `EAN${Math.round(gas.o2)}` : tr('powietrze') });
  if (clock) readout.push({ label: tr('godzina'), value: clock });

  const toggles: { key: SeriesKey; label: string; color: string }[] = [
    ...(has.temp ? [{ key: 'temp' as const, label: tr('temperatura'), color: colors.temp }] : []),
    { key: 'rate', label: tr('prędkość'), color: colors.dive },
    ...(has.pressure ? [{ key: 'pressure' as const, label: tr('butla'), color: colors.info }] : []),
  ];

  const cx = chart ? chart.x(m.t) : 0;
  const cy = chart ? chart.y(m.depth) : 0;
  const cursorVisible = chart && m.t >= view[0] && m.t <= view[1];

  return (
    <>
      <View style={styles.readout}>
        {readout.map((r) => (
          <View key={r.label} style={styles.cell}>
            <Text style={[styles.cellValue, r.color ? { color: r.color } : null]} numberOfLines={1}>
              {r.value}
              {r.unit ? <Text style={styles.cellUnit}> {r.unit}</Text> : null}
            </Text>
            <Text style={styles.cellLabel} numberOfLines={1}>
              {r.label}
            </Text>
          </View>
        ))}
      </View>
      {near.length ? (
        <Text style={styles.event} numberOfLines={2}>
          ⚑ {near.map(eventLabel).join(', ')}
        </Text>
      ) : m.rate > limit + 0.5 ? (
        <Text style={styles.event}>{tr('Za szybko: limit {limit} m/min na tej głębokości', { limit })}</Text>
      ) : null}

      <View
        style={styles.chart}
        onLayout={(e: LayoutChangeEvent) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => handleTouch(e, true)}
        onResponderMove={(e) => handleTouch(e, false)}
        onResponderRelease={endTouch}
        onResponderTerminate={endTouch}
      >
        {chart ? (
          <Svg width={size.w} height={size.h} pointerEvents="none">
            {chart.dMin <= 3 && chart.dMax >= 6 ? (
              <Rect x={PAD.left} y={chart.y(3)} width={plotW} height={chart.y(6) - chart.y(3)} fill="rgba(255,176,32,0.10)" />
            ) : null}
            {chart.depthTicks.map((d) => (
              <G key={`d${d}`}>
                <Line x1={PAD.left} x2={size.w - PAD.right} y1={chart.y(d)} y2={chart.y(d)} stroke={colors.border} strokeWidth={1} />
                <SvgText x={PAD.left - 6} y={chart.y(d) + 4} fill={colors.muted} fontSize={10} textAnchor="end">
                  {Number.isInteger(d) ? d : d.toFixed(1)}
                </SvgText>
              </G>
            ))}
            {chart.timeTicks.map((t) => (
              <G key={`t${t}`}>
                <Line x1={chart.x(t)} x2={chart.x(t)} y1={PAD.top} y2={size.h - PAD.bottom} stroke={colors.border} strokeWidth={0.5} />
                <SvgText x={chart.x(t)} y={size.h - 8} fill={colors.muted} fontSize={10} textAnchor="middle">
                  {chart.tStep < 60 ? mmss(t) : `${Math.round(t / 60)}′`}
                </SvgText>
              </G>
            ))}
            <Path d={chart.area} fill={colors.depthFill} />
            {chart.extra.temp ? <Path d={chart.extra.temp.path} stroke={colors.temp} strokeWidth={1.5} fill="none" opacity={0.85} /> : null}
            {chart.extra.pressure ? <Path d={chart.extra.pressure.path} stroke={colors.info} strokeWidth={1.5} fill="none" opacity={0.85} /> : null}
            {chart.extra.rate ? (
              <>
                <Line x1={PAD.left} x2={size.w - PAD.right} y1={chart.extra.rate.sy(0)} y2={chart.extra.rate.sy(0)} stroke={colors.dive} strokeWidth={0.5} strokeDasharray="3,3" />
                <Path d={chart.extra.rate.path} stroke={colors.dive} strokeWidth={1.2} fill="none" opacity={0.8} />
              </>
            ) : null}
            <Path d={chart.line} stroke={colors.depth} strokeWidth={2} fill="none" strokeLinejoin="round" />
            {chart.fast.map((d, i) => (
              <Path key={`f${i}`} d={d} stroke={colors.dive} strokeWidth={4} fill="none" strokeLinecap="round" />
            ))}
            {chart.events.map((ev, i) => (
              <Circle key={`e${i}`} cx={ev.cx} cy={ev.cy} r={4} fill={ev.e.type === 'ascent' ? colors.dive : colors.warning} stroke={colors.background} strokeWidth={1.5} />
            ))}

            {cursorVisible ? (
              <G>
                <Line x1={cx} x2={cx} y1={PAD.top} y2={size.h - PAD.bottom} stroke={colors.text} strokeWidth={1} opacity={0.7} />
                <Line x1={PAD.left} x2={size.w - PAD.right} y1={cy} y2={cy} stroke={colors.text} strokeWidth={0.7} strokeDasharray="4,3" opacity={0.5} />
                {chart.extra.temp && m.temp !== undefined ? <Circle cx={cx} cy={chart.extra.temp.sy(m.temp)} r={3.5} fill={colors.temp} /> : null}
                {chart.extra.pressure && m.pressure !== undefined ? <Circle cx={cx} cy={chart.extra.pressure.sy(m.pressure)} r={3.5} fill={colors.info} /> : null}
                {chart.extra.rate ? <Circle cx={cx} cy={chart.extra.rate.sy(m.rate)} r={3.5} fill={colors.dive} /> : null}
                <Circle cx={cx} cy={cy} r={6} fill={colors.depth} stroke={colors.background} strokeWidth={2} />
                <Rect x={0} y={cy - 9} width={PAD.left - 2} height={18} rx={4} fill={colors.text} />
                <SvgText x={(PAD.left - 2) / 2} y={cy + 4} fill={colors.background} fontSize={10} fontWeight="700" textAnchor="middle">
                  {m.depth.toFixed(1)}
                </SvgText>
                <Rect x={Math.min(Math.max(cx - 24, 0), size.w - 48)} y={size.h - PAD.bottom + 4} width={48} height={18} rx={4} fill={colors.text} />
                <SvgText x={Math.min(Math.max(cx, 24), size.w - 24)} y={size.h - PAD.bottom + 17} fill={colors.background} fontSize={10} fontWeight="700" textAnchor="middle">
                  {mmss(m.t)}
                </SvgText>
              </G>
            ) : null}
          </Svg>
        ) : null}
      </View>

      <View style={styles.toolbar}>
        <IconBtn icon="chevron-back" onPress={() => step(-1)} label={tr('Poprzednia próbka')} />
        <IconBtn icon="chevron-forward" onPress={() => step(1)} label={tr('Następna próbka')} />
        <View style={{ flex: 1 }} />
        <IconBtn icon="remove" onPress={() => zoomBy(2)} label={tr('Oddal')} disabled={!zoomed} />
        <IconBtn icon="add" onPress={() => zoomBy(0.5)} label={tr('Przybliż')} disabled={view[1] - view[0] <= MIN_SPAN} />
        <IconBtn icon="scan-outline" onPress={() => setView([0, tEnd])} label={tr('Cały profil')} disabled={!zoomed} />
      </View>
      <View style={styles.toggles}>
        {toggles.map((t) => {
          const on = series[t.key];
          return (
            <Pressable key={t.key} onPress={() => setSeries((s) => ({ ...s, [t.key]: !s[t.key] }))} style={[styles.chip, on && { borderColor: t.color }]}>
              <View style={[styles.chipDot, { backgroundColor: on ? t.color : colors.border }]} />
              <Text style={[styles.chipText, on && { color: colors.text }]}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.hint}>{tr('Przesuń palcem po wykresie, żeby odczytać dane z każdej chwili. Dwoma palcami przybliżasz i przesuwasz oś czasu.')}</Text>
    </>
  );
}

function IconBtn({ icon, onPress, label, disabled }: { icon: keyof typeof Ionicons.glyphMap; onPress: () => void; label: string; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityLabel={label} hitSlop={6} style={({ pressed }) => [styles.iconBtn, disabled && { opacity: 0.35 }, pressed && { opacity: 0.6 }]}>
      <Ionicons name={icon} size={20} color={colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background, paddingBottom: space.l },
  headerIcons: { flexDirection: 'row', gap: 18, alignItems: 'center' },
  empty: { color: colors.muted, textAlign: 'center', marginTop: 80 },
  readout: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: space.m, paddingTop: space.s, rowGap: space.s },
  cell: { width: '25%', paddingHorizontal: space.xs },
  cellValue: { color: colors.text, fontSize: 18, fontWeight: '700', fontVariant: ['tabular-nums'] },
  cellUnit: { color: colors.muted, fontSize: 11, fontWeight: '400' },
  cellLabel: { color: colors.muted, fontSize: 11 },
  event: { color: colors.dive, fontSize: 12, paddingHorizontal: space.l, paddingTop: space.xs },
  chart: { flex: 1, marginTop: space.s, marginHorizontal: space.xs },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: space.s, paddingHorizontal: space.l, paddingTop: space.s },
  iconBtn: { width: 40, height: 36, borderRadius: radius.s, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  toggles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s, paddingHorizontal: space.l, paddingTop: space.s },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.m, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  chipDot: { width: 8, height: 8, borderRadius: 4 },
  chipText: { color: colors.muted, fontSize: 13 },
  hint: { color: colors.muted, fontSize: 11, lineHeight: 15, paddingHorizontal: space.l, paddingTop: space.s },
});
