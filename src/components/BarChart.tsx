import { useState } from 'react';
import { LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';
import Svg, { G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import { colors } from '@/theme';

export type ChartBar = { key: string; label: string; value: number; detail?: string };

const PLOT = 120;
const TOP = 18; // room for the value label above the tallest bar
const BOTTOM = 22; // x labels
const GAP = 4;

/** Bar with 4 px rounded top corners, anchored to the baseline. */
function barPath(x: number, w: number, top: number, base: number) {
  const r = Math.min(4, w / 2, base - top);
  if (base - top <= 0.5) return '';
  return `M${x} ${base}V${top + r}Q${x} ${top} ${x + r} ${top}H${x + w - r}Q${x + w} ${top} ${x + w} ${top + r}V${base}Z`;
}

/**
 * One-series bar chart: thin accent bars, a baseline, labels under the bars
 * and the value only on the tallest and the tapped bar. Tapping a bar shows
 * its details above the chart.
 */
export function BarChart({ bars, unit, summary }: { bars: ChartBar[]; unit: (n: number) => string; summary?: string }) {
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const max = Math.max(1, ...bars.map((b) => b.value));
  const n = Math.max(1, bars.length);
  const slot = width / n;
  const bw = Math.max(4, Math.min(36, slot - GAP));
  const base = TOP + PLOT;
  const tallest = bars.reduce((a, b) => (b.value > a.value ? b : a), bars[0]);
  const sel = bars.find((b) => b.key === selected) ?? null;
  // Thin out x labels so they never collide (about 34 px per label).
  const every = Math.max(1, Math.ceil(34 / Math.max(1, slot)));

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  return (
    <View>
      <Text style={styles.readout} numberOfLines={1}>
        {sel ? `${sel.label}: ${unit(sel.value)}${sel.detail ? ` · ${sel.detail}` : ''}` : (summary ?? ' ')}
      </Text>
      <View onLayout={onLayout} accessible accessibilityLabel={bars.map((b) => `${b.label}: ${unit(b.value)}`).join(', ')}>
        {width > 0 ? (
          <Svg width={width} height={base + BOTTOM}>
            {bars.map((b, i) => {
              const x = i * slot + (slot - bw) / 2;
              const top = base - (b.value / max) * PLOT;
              const active = selected === null || selected === b.key;
              const showValue = b.value > 0 && (b.key === selected || (selected === null && b.key === tallest?.key));
              return (
                <G key={b.key}>
                  <Path d={barPath(x, bw, top, base)} fill={colors.accent} opacity={active ? 1 : 0.35} />
                  {showValue ? (
                    <SvgText x={x + bw / 2} y={top - 5} fontSize={11} fontWeight="700" fill={colors.text} textAnchor="middle">
                      {String(b.value)}
                    </SvgText>
                  ) : null}
                  {i % every === 0 ? (
                    <SvgText x={x + bw / 2} y={base + 15} fontSize={10} fill={colors.muted} textAnchor="middle">
                      {b.label}
                    </SvgText>
                  ) : null}
                  {/* Hit target: the whole column, bigger than the bar. */}
                  <Rect x={i * slot} y={0} width={slot} height={base + BOTTOM} fill="transparent" onPress={() => setSelected(selected === b.key ? null : b.key)} />
                </G>
              );
            })}
            <Line x1={0} x2={width} y1={base + 0.5} y2={base + 0.5} stroke={colors.border} strokeWidth={1} />
          </Svg>
        ) : (
          <View style={{ height: base + BOTTOM }} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  readout: { color: colors.muted, fontSize: 13, fontWeight: '600', marginBottom: 4, minHeight: 18 },
});
