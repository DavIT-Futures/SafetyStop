import type { RawDive, RawSample } from '@modules/dive-computer';

/** A dive built from [seconds, metres] points, like the native core would send it. */
export function rawDive(points: [number, number][], extra: Partial<RawDive> = {}): RawDive {
  const samples: RawSample[] = points.map(([t, depth]) => ({ t, depth }));
  return {
    fingerprint: extra.fingerprint ?? 'abcd',
    datetime: '2024-05-01T10:00:00',
    durationSec: points.length ? points[points.length - 1][0] : 0,
    maxDepth: points.reduce((m, p) => Math.max(m, p[1]), 0),
    gasmixes: [{ o2: 21, he: 0 }],
    tanks: [],
    events: [],
    ...extra,
    samples: extra.samples ?? samples,
  };
}

/**
 * A typical recreational dive: descent at 18 m/min, bottom time, ascent at
 * `ascent` m/min to 5 m, 3 min safety stop, then up. One sample every `step` s.
 */
export function squareDive(opts: { depth?: number; bottomMin?: number; ascent?: number; step?: number; stopMin?: number } = {}): [number, number][] {
  const { depth = 20, bottomMin = 30, ascent = 9, step = 10, stopMin = 3 } = opts;
  const pts: [number, number][] = [];
  let t = 0;
  let d = 0;
  const push = () => pts.push([t, Math.round(d * 100) / 100]);
  push();
  while (d < depth) {
    t += step;
    d = Math.min(depth, d + (18 * step) / 60);
    push();
  }
  for (let i = 0; i < (bottomMin * 60) / step; i++) {
    t += step;
    push();
  }
  while (d > 5) {
    t += step;
    d = Math.max(5, d - (ascent * step) / 60);
    push();
  }
  for (let i = 0; i < (stopMin * 60) / step; i++) {
    t += step;
    push();
  }
  while (d > 0) {
    t += step;
    d = Math.max(0, d - (9 * step) / 60);
    push();
  }
  return pts;
}

/** Linear profile helper for duplicate tests: [t, d] every 20 s. */
export function profileOf(points: [number, number][]): [number, number][] {
  return points.filter((_, i) => i % 2 === 0);
}
