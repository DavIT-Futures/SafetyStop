import type { RawDive, RawEvent } from '@modules/dive-computer';

/** Pelagic (Aqualung) limits: 18 m/min deeper than 18 m, 9 m/min at 18 m and shallower. */
export function ascentLimit(depth: number): number {
  return depth > 18 ? 18 : 9;
}

export type ProfilePoint = { t: number; depth: number; temp?: number };

export type AscentSegment = {
  /** Seconds since dive start. */
  from: number;
  to: number;
  /** Fastest smoothed ascent rate in the segment, m/min. */
  maxRate: number;
  depth: number;
};

export type DiveAnalysis = {
  points: ProfilePoint[];
  /** Smoothed ascent rate (m/min, positive = up) for each point. */
  rates: number[];
  maxAscentRate: number;
  maxAscentRateDepth: number;
  /** Stretches where the ascent was faster than the limit. */
  fastAscents: AscentSegment[];
  /** Ascent-rate alarms logged by the computer itself. */
  ascentEvents: RawEvent[];
  /** Safety stop: seconds spent between 3 and 6 m in the last part of the dive. */
  safetyStopSec: number;
};

const WINDOW_SEC = 10;
/** Ignore rounding noise right at the limit (depth is sampled in cm). */
const TOLERANCE = 0.5;

export function profilePoints(dive: RawDive): ProfilePoint[] {
  const points: ProfilePoint[] = [];
  for (const s of dive.samples) {
    if (s.depth === undefined) continue;
    points.push({ t: s.t, depth: s.depth, temp: s.temp });
  }
  return points;
}

export function analyzeDive(dive: RawDive): DiveAnalysis {
  const points = profilePoints(dive);
  const rates = new Array<number>(points.length).fill(0);

  // Rate over a ~10 s window, so single-sample jitter (waves, moving the
  // wrist) doesn't look like a fast ascent.
  let j = 0;
  for (let i = 0; i < points.length; i++) {
    while (j < i && points[i].t - points[j + 1].t >= WINDOW_SEC) j++;
    const dt = points[i].t - points[j].t;
    rates[i] = dt > 0 ? ((points[j].depth - points[i].depth) / dt) * 60 : 0;
  }

  let maxAscentRate = 0;
  let maxAscentRateDepth = 0;
  const fastAscents: AscentSegment[] = [];
  let current: AscentSegment | null = null;

  for (let i = 0; i < points.length; i++) {
    const rate = rates[i];
    const depth = points[i].depth;
    if (rate > maxAscentRate) {
      maxAscentRate = rate;
      maxAscentRateDepth = depth;
    }
    const fast = rate > ascentLimit(depth) + TOLERANCE && points[i].t - points[0].t >= WINDOW_SEC;
    if (fast) {
      if (!current) current = { from: points[Math.max(0, i - 1)].t, to: points[i].t, maxRate: rate, depth };
      current.to = points[i].t;
      if (rate > current.maxRate) {
        current.maxRate = rate;
        current.depth = depth;
      }
    } else if (current) {
      fastAscents.push(current);
      current = null;
    }
  }
  if (current) fastAscents.push(current);

  // Safety stop: time at 3–6 m after the deepest point.
  let deepest = 0;
  points.forEach((p, i) => {
    if (p.depth > points[deepest].depth) deepest = i;
  });
  let safetyStopSec = 0;
  for (let i = deepest + 1; i < points.length; i++) {
    const d = points[i].depth;
    if (d >= 3 && d <= 6.5) safetyStopSec += points[i].t - points[i - 1].t;
  }

  return {
    points,
    rates,
    maxAscentRate,
    maxAscentRateDepth,
    fastAscents,
    ascentEvents: dive.events.filter((e) => e.type === 'ascent'),
    safetyStopSec,
  };
}

/** Minutes between the end of the previous dive and the start of this one. */
export function surfaceIntervalMin(previous: { datetime: string | null; durationSec: number | null } | null, datetime: string | null): number | null {
  if (!previous?.datetime || !datetime) return null;
  const prevEnd = Date.parse(previous.datetime) + (previous.durationSec ?? 0) * 1000;
  const start = Date.parse(datetime);
  if (!Number.isFinite(prevEnd) || !Number.isFinite(start) || start < prevEnd) return null;
  return Math.round((start - prevEnd) / 60000);
}

/** Great-circle distance in km. */
export function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
