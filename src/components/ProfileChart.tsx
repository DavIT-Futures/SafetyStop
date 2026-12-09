import { useMemo, useState } from 'react';
import { LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import type { DiveAnalysis } from '@/dive/analysis';
import { colors } from '@/theme';

import { tr } from '@/i18n';

type Props = {
  analysis: DiveAnalysis;
  height?: number;
};

const PAD = { left: 34, right: 10, top: 10, bottom: 22 };

function niceStep(max: number, target: number): number {
  const raw = max / target;
  const steps = [1, 2, 5, 10, 15, 20, 30, 60];
  return steps.find((s) => s >= raw) ?? Math.ceil(raw);
}

/**
 * Depth profile (depth grows downward) with the 3–6 m safety-stop band,
 * stretches where the ascent was too fast (red) and the computer's own
 * ascent-rate alarms (red dots).
 */
export function ProfileChart({ analysis, height = 220 }: Props) {
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  const chart = useMemo(() => {
    const pts = analysis.points;
    if (width === 0 || pts.length < 2) return null;

    const tMax = Math.max(pts[pts.length - 1].t, 60);
    const dMaxRaw = Math.max(...pts.map((p) => p.depth), 6);
    const dStep = niceStep(dMaxRaw, 4);
    const dMax = Math.ceil(dMaxRaw / dStep) * dStep;
    const w = width - PAD.left - PAD.right;
    const h = height - PAD.top - PAD.bottom;
    const x = (t: number) => PAD.left + (t / tMax) * w;
    const y = (d: number) => PAD.top + (d / dMax) * h;

    // Keep paths light: at most ~2 points per pixel.
    const stride = Math.max(1, Math.floor(pts.length / (w * 2)));
    const sampled = pts.filter((_, i) => i % stride === 0 || i === pts.length - 1);

    const line = sampled.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.depth).toFixed(1)}`).join('');
    const area = `${line}L${x(sampled[sampled.length - 1].t).toFixed(1)},${PAD.top}L${x(sampled[0].t).toFixed(1)},${PAD.top}Z`;

    const fast = analysis.fastAscents.map((seg) => {
      const segPts = pts.filter((p) => p.t >= seg.from && p.t <= seg.to);
      return segPts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.depth).toFixed(1)}`).join('');
    });

    const depthAt = (t: number) => {
      let best = pts[0];
      for (const p of pts) {
        if (Math.abs(p.t - t) < Math.abs(best.t - t)) best = p;
      }
      return best.depth;
    };
    const alarms = analysis.ascentEvents.map((e) => ({ cx: x(e.t), cy: y(depthAt(e.t)) }));

    const depthTicks: number[] = [];
    for (let d = 0; d <= dMax; d += dStep) depthTicks.push(d);
    const tStepMin = niceStep(tMax / 60, 5);
    const timeTicks: number[] = [];
    for (let m = 0; m * 60 <= tMax; m += tStepMin) timeTicks.push(m);

    return { x, y, line, area, fast, alarms, depthTicks, timeTicks, dMax };
  }, [analysis, width, height]);

  return (
    <View onLayout={onLayout} style={{ height }}>
      {chart ? (
        <Svg width={width} height={height}>
          {/* Safety stop band 3–6 m */}
          {chart.dMax >= 6 ? (
            <Rect
              x={PAD.left}
              y={chart.y(3)}
              width={width - PAD.left - PAD.right}
              height={chart.y(6) - chart.y(3)}
              fill="rgba(255,176,32,0.08)"
            />
          ) : null}
          {chart.depthTicks.map((d) => (
            <G key={`d${d}`}>
              <Line x1={PAD.left} x2={width - PAD.right} y1={chart.y(d)} y2={chart.y(d)} stroke={colors.border} strokeWidth={1} />
              <SvgText x={PAD.left - 6} y={chart.y(d) + 4} fill={colors.muted} fontSize={10} textAnchor="end">
                {d}
              </SvgText>
            </G>
          ))}
          {chart.timeTicks.map((m) => (
            <SvgText key={`t${m}`} x={chart.x(m * 60)} y={height - 6} fill={colors.muted} fontSize={10} textAnchor="middle">
              {m}′
            </SvgText>
          ))}
          <Path d={chart.area} fill={colors.depthFill} />
          <Path d={chart.line} stroke={colors.depth} strokeWidth={2} fill="none" strokeLinejoin="round" />
          {chart.fast.map((d, i) => (
            <Path key={`f${i}`} d={d} stroke={colors.dive} strokeWidth={4} fill="none" strokeLinecap="round" />
          ))}
          {chart.alarms.map((a, i) => (
            <Circle key={`a${i}`} cx={a.cx} cy={a.cy} r={4} fill={colors.dive} stroke={colors.background} strokeWidth={1.5} />
          ))}
        </Svg>
      ) : (
        <Text style={styles.empty}>{tr('Brak profilu')}</Text>
      )}
    </View>
  );
}

export function ProfileLegend({ hasFast, hasAlarms }: { hasFast: boolean; hasAlarms: boolean }) {
  return (
    <View style={styles.legend}>
      <LegendItem color={colors.depth} label={tr('głębokość (m)')} />
      <LegendItem color="rgba(255,176,32,0.5)" label={tr('strefa 3–6 m')} />
      {hasFast ? <LegendItem color={colors.dive} label={tr('za szybkie wynurzanie')} /> : null}
      {hasAlarms ? <LegendItem color={colors.dive} label={tr('alarm komputera')} dot /> : null}
    </View>
  );
}

function LegendItem({ color, label, dot }: { color: string; label: string; dot?: boolean }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendSwatch, { backgroundColor: color }, dot && styles.legendDot]} />
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { color: colors.muted, textAlign: 'center', marginTop: 80 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 6 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendSwatch: { width: 14, height: 4, borderRadius: 2 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { color: colors.muted, fontSize: 12 },
});
