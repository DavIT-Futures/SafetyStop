import { memo, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';

import { project, world } from '@/map/world';
import { colors } from '@/theme';

export type MapPoint = { key: string; lat: number; lon: number; dives: number; label: string };
export type ViewBox = { x: number; y: number; w: number; h: number };

/** Mixes two #rrggbb colours (t = 0 → a, 1 → b). */
export function mix(a: string, b: string, t: number): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}

/** Sequential steps of the accent hue for 1–5, 6–20 and 21+ dives. */
export const STEPS = [
  { from: 1, color: () => mix(colors.surfaceAlt, colors.accent, 0.38) },
  { from: 6, color: () => mix(colors.surfaceAlt, colors.accent, 0.68) },
  { from: 21, color: () => colors.accent },
];
const stepColor = (dives: number) => [...STEPS].reverse().find((s) => dives >= s.from)!.color();

/**
 * World map with visited countries shaded by number of dives and a dot for
 * every dive place. Countries too small to draw (Maldives) still show their dots.
 */
export const WorldMap = memo(function WorldMap({
  visited,
  points,
  view,
  selected,
  onSelectCountry,
  onSelectPoint,
}: {
  visited: Map<string, number>;
  points: MapPoint[];
  view?: ViewBox | null;
  selected?: string | null;
  onSelectCountry?: (cc: string) => void;
  onSelectPoint?: (p: MapPoint) => void;
}) {
  const w = world();
  const vb = view ?? { x: 0, y: 0, w: w.w, h: w.h };
  const scale = vb.w / w.w; // marks keep their size on screen when zoomed in
  const land = colors.surfaceAlt;
  const border = colors.background;

  const shapes = useMemo(
    () =>
      w.countries.map((c) => {
        const n = visited.get(c.cc) ?? 0;
        return { cc: c.cc, d: c.d, fill: n ? stepColor(n) : land, visited: n > 0 };
      }),
    [w, visited, land],
  );
  const dots = useMemo(() => points.map((p) => ({ p, xy: project(p.lat, p.lon) })), [points]);
  const sel = selected ? shapes.find((s) => s.cc === selected) : null;

  return (
    <View style={[styles.box, { aspectRatio: vb.w / vb.h }]}>
      <Svg width="100%" height="100%" viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}>
        <G>
          {shapes.map((s) => (
            <Path
              key={s.cc}
              d={s.d}
              fill={s.fill}
              stroke={border}
              strokeWidth={0.6 * scale}
              onPress={onSelectCountry && s.visited ? () => onSelectCountry(s.cc) : undefined}
            />
          ))}
          {sel ? <Path d={sel.d} fill="none" stroke={colors.text} strokeWidth={1.6 * scale} /> : null}
        </G>
        {dots.map(({ p, xy }) => (
          <G key={p.key}>
            {onSelectPoint ? <Circle cx={xy[0]} cy={xy[1]} r={14 * scale} fill="transparent" onPress={() => onSelectPoint(p)} /> : null}
            <Circle
              cx={xy[0]}
              cy={xy[1]}
              r={(p.dives >= 10 ? 5 : p.dives >= 3 ? 4 : 3.2) * scale}
              fill={colors.accent}
              stroke={colors.surface}
              strokeWidth={1.5 * scale}
              onPress={onSelectPoint ? () => onSelectPoint(p) : undefined}
            />
          </G>
        ))}
      </Svg>
    </View>
  );
});

const styles = StyleSheet.create({
  box: { width: '100%' },
});
