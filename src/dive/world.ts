import type { ChartBar } from '@/components/BarChart';
import type { MapPoint } from '@/components/WorldMap';
import type { StatsDive } from '@/db/database';
import { tr } from '@/i18n';
import { CONTINENTS, worldCountry } from '@/map/world';

import { diveCountry } from './stats';
import { MONTHS } from './summary';

export type Continent = (typeof CONTINENTS)[number];

export const continentName = (c: string): string =>
  ({
    Europe: tr('Europa'),
    Africa: tr('Afryka'),
    Asia: tr('Azja'),
    Oceania: tr('Oceania'),
    'North America': tr('Ameryka Północna'),
    'South America': tr('Ameryka Południowa'),
  })[c] ?? c;

/** Everything "Mój świat" draws, from the same dives as the statistics. */
export function worldStats(dives: StatsDive[]) {
  const visited = new Map<string, number>();
  const continents = new Map<string, number>();
  const places = new Map<string, { lat: number; lon: number; dives: number; names: Map<string, number>; cc: string | null }>();

  for (const d of dives) {
    const c = diveCountry(d);
    if (c?.cc) {
      visited.set(c.cc, (visited.get(c.cc) ?? 0) + 1);
      const ct = worldCountry(c.cc)?.ct;
      if (ct) continents.set(ct, (continents.get(ct) ?? 0) + 1);
    }
    const lat = d.lat ?? d.siteLat;
    const lon = d.lon ?? d.siteLon;
    if (lat === null || lon === null) continue;
    // Nearby dives (about 2 km) are one place on the map.
    const key = `${(lat / 0.02).toFixed(0)},${(lon / 0.02).toFixed(0)}`;
    const p = places.get(key) ?? { lat, lon, dives: 0, names: new Map<string, number>(), cc: c?.cc ?? null };
    p.dives++;
    const name = d.siteName ?? d.siteRegion;
    if (name) p.names.set(name, (p.names.get(name) ?? 0) + 1);
    places.set(key, p);
  }

  const points: (MapPoint & { cc: string | null })[] = [...places.entries()]
    .map(([key, p]) => ({
      key,
      lat: p.lat,
      lon: p.lon,
      dives: p.dives,
      cc: p.cc,
      label: [...p.names.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? tr('Nurkowanie'),
    }))
    // Small dots on top of big ones.
    .sort((a, b) => b.dives - a.dives);

  return { visited, continents, points, total: dives.length };
}

/* -------------------------------------------------------------------- charts */

/** Dives per month for the 12 months ending with the newest dive. */
export function monthBars(dives: StatsDive[]): ChartBar[] {
  const dated = dives.filter((d) => d.datetime);
  if (!dated.length) return [];
  const last = dated[dated.length - 1].datetime!;
  let y = Number(last.slice(0, 4));
  let m = Number(last.slice(5, 7)) - 1;
  const out: ChartBar[] = [];
  for (let i = 0; i < 12; i++) {
    const key = `${y}-${String(m + 1).padStart(2, '0')}`;
    const value = dated.filter((d) => d.datetime!.startsWith(key)).length;
    out.unshift({ key, label: MONTHS[m], value, detail: String(y) });
    m--;
    if (m < 0) {
      m = 11;
      y--;
    }
  }
  return out;
}

export function yearBars(dives: StatsDive[]): ChartBar[] {
  const years = new Map<string, number>();
  for (const d of dives) if (d.datetime) years.set(d.datetime.slice(0, 4), (years.get(d.datetime.slice(0, 4)) ?? 0) + 1);
  const keys = [...years.keys()].sort();
  if (!keys.length) return [];
  const out: ChartBar[] = [];
  for (let y = Number(keys[0]); y <= Number(keys[keys.length - 1]); y++) {
    out.push({ key: String(y), label: `'${String(y).slice(2)}`, value: years.get(String(y)) ?? 0, detail: String(y) });
  }
  return out;
}

function buckets(values: number[], edges: number[], label: (from: number, to: number | null) => string): ChartBar[] {
  return edges.map((from, i) => {
    const to = edges[i + 1] ?? null;
    const value = values.filter((v) => v >= from && (to === null || v < to)).length;
    return { key: String(from), label: label(from, to), value };
  });
}

/** Maximum depth in the ranges that matter for certification levels. */
export function depthBars(dives: StatsDive[]): ChartBar[] {
  const v = dives.map((d) => d.maxDepth).filter((x): x is number => x !== null);
  return buckets(v, [0, 10, 18, 30, 40], (a, b) => (b === null ? `${a}+` : `${a}–${b}`));
}

export function durationBars(dives: StatsDive[]): ChartBar[] {
  const v = dives.map((d) => (d.durationSec === null ? null : d.durationSec / 60)).filter((x): x is number => x !== null);
  return buckets(v, [0, 30, 45, 60, 75], (a, b) => (b === null ? `${a}+` : a === 0 ? `<${b}` : `${a}–${b}`));
}

/** Water temperature in 2 °C steps between the coldest and the warmest dive. */
export function tempBars(dives: StatsDive[]): ChartBar[] {
  const v = dives.map((d) => d.tempMin).filter((x): x is number => x !== null);
  if (!v.length) return [];
  const lo = Math.floor(Math.min(...v) / 2) * 2;
  const hi = Math.floor(Math.max(...v) / 2) * 2;
  const edges: number[] = [];
  for (let t = lo; t <= hi; t += 2) edges.push(t);
  return buckets(v, edges, (a) => `${a}°`).map((b, i) => ({ ...b, detail: `${edges[i]}–${edges[i] + 2} °C` }));
}
