import { countryCodeByName, countryName, nearestCatalog } from '@/data/catalog';
import type { StatsDive } from '@/db/database';

import { formatHours } from './summary';

export type Bar = { label: string; value: number; detail?: string };
export type CountryCount = { cc: string | null; name: string; dives: number; sites: number; last: string | null };
export type Trip = { from: string; to: string; /** Last dive within 4 days: probably still on this trip. */ recent: boolean; dives: number; totalSec: number; maxDepth: number | null; days: number; countries: string[] };

/** Regional-indicator emoji flag for an ISO country code ("MV" → 🇲🇻). */
export function flag(cc: string | null | undefined): string {
  if (!cc || !/^[A-Za-z]{2}$/.test(cc)) return '🌊';
  return String.fromCodePoint(...[...cc.toUpperCase()].map((c) => 0x1f1a5 + c.charCodeAt(0)));
}

const gpsCountry = new Map<string, string | null>();

/**
 * Country of a dive: the assigned site's country, else the nearest catalog
 * site to the dive's (or site's) GPS within 150 km, else the last part of the
 * site's region ("Ari Atoll, Malediwy").
 */
export function diveCountry(d: StatsDive): { cc: string | null; name: string } | null {
  if (d.siteCountry && /^[A-Z]{2}$/i.test(d.siteCountry)) {
    return { cc: d.siteCountry.toUpperCase(), name: countryName(d.siteCountry) ?? d.siteCountry };
  }
  const lat = d.lat ?? d.siteLat;
  const lon = d.lon ?? d.siteLon;
  if (lat !== null && lon !== null) {
    const key = `${lat.toFixed(1)},${lon.toFixed(1)}`;
    let cc = gpsCountry.get(key);
    if (cc === undefined) {
      cc = nearestCatalog({ lat, lon }, 5, 150).find((n) => n.item.cc)?.item.cc ?? null;
      gpsCountry.set(key, cc);
    }
    if (cc) return { cc, name: countryName(cc) ?? cc };
  }
  const tail = (d.siteCountry ?? d.siteRegion)?.split(',').pop()?.trim();
  if (!tail) return null;
  const cc = countryCodeByName(tail);
  return cc ? { cc, name: countryName(cc) ?? tail } : { cc: null, name: tail };
}

const DAY = 86400000;
const dayOf = (iso: string) => Date.parse(iso.slice(0, 10) + 'T00:00:00Z');

/** Latest trip: dive days with gaps of at most 3 days, ending at the newest dive. */
export function latestTrip(dives: StatsDive[]): Trip | null {
  const dated = dives.filter((d): d is StatsDive & { datetime: string } => !!d.datetime);
  if (!dated.length) return null;
  let start = dated.length - 1;
  while (start > 0 && dayOf(dated[start].datetime) - dayOf(dated[start - 1].datetime) <= 3 * DAY) start--;
  const trip = dated.slice(start);
  const countries = [...new Set(trip.map((d) => diveCountry(d)?.name).filter((x): x is string => !!x))];
  const depths = trip.map((d) => d.maxDepth).filter((x): x is number => x !== null);
  return {
    from: trip[0].datetime,
    to: trip[trip.length - 1].datetime,
    recent: Date.now() - dayOf(trip[trip.length - 1].datetime) < 4 * DAY,
    dives: trip.length,
    totalSec: trip.reduce((n, d) => n + (d.durationSec ?? 0), 0),
    maxDepth: depths.length ? Math.max(...depths) : null,
    days: new Set(trip.map((d) => d.datetime.slice(0, 10))).size,
    countries,
  };
}

export function computeStats(dives: StatsDive[]) {
  const total = dives.length;
  const totalSec = dives.reduce((n, d) => n + (d.durationSec ?? 0), 0);
  const depths = dives.map((d) => d.maxDepth).filter((x): x is number => x !== null);
  const days = new Set(dives.map((d) => d.datetime?.slice(0, 10)).filter(Boolean)).size;

  const byYear = new Map<string, { n: number; sec: number }>();
  const byCountry = new Map<string, CountryCount & { siteSet: Set<string> }>();
  const bySite = new Map<string, number>();
  for (const d of dives) {
    const y = d.datetime?.slice(0, 4) ?? '?';
    const e = byYear.get(y) ?? { n: 0, sec: 0 };
    e.n++;
    e.sec += d.durationSec ?? 0;
    byYear.set(y, e);
    const c = diveCountry(d);
    if (c) {
      const key = c.cc ?? c.name;
      const entry = byCountry.get(key) ?? { cc: c.cc, name: c.name, dives: 0, sites: 0, last: null, siteSet: new Set<string>() };
      entry.dives++;
      if (d.siteName) entry.siteSet.add(d.siteName);
      if (d.datetime && (!entry.last || d.datetime > entry.last)) entry.last = d.datetime;
      byCountry.set(key, entry);
    }
    if (d.siteName) bySite.set(d.siteName, (bySite.get(d.siteName) ?? 0) + 1);
  }

  const pick = (cmp: (a: StatsDive, b: StatsDive) => number, filter: (d: StatsDive) => boolean) =>
    dives.filter(filter).sort(cmp)[0] ?? null;

  const withAlarm = dives.filter((d) => d.ascentWarnings > 0).length;
  const withFast = dives.filter((d) => d.fastAscents > 0).length;
  const last10 = dives.slice(-10);
  const last10Fast = last10.filter((d) => d.fastAscents > 0 || d.ascentWarnings > 0).length;
  const countries: CountryCount[] = [...byCountry.values()]
    .map(({ siteSet, ...c }) => ({ ...c, sites: siteSet.size }))
    .sort((a, b) => b.dives - a.dives);

  return {
    total,
    totalSec,
    days,
    maxDepth: depths.length ? Math.max(...depths) : null,
    avgDepth: depths.length ? depths.reduce((a, b) => a + b, 0) / depths.length : null,
    avgMin: total ? totalSec / total / 60 : null,
    nitrox: dives.filter((d) => (d.o2 ?? 21) > 21.5).length,
    years: [...byYear.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([label, e]): Bar => ({ label, value: e.n, detail: formatHours(e.sec) })),
    countries,
    countryBars: countries.map((c): Bar => ({ label: `${flag(c.cc)}  ${c.name}`, value: c.dives })),
    siteCount: bySite.size,
    sites: [...bySite.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([label, value]): Bar => ({ label, value })),
    unassigned: dives.filter((d) => !d.siteId).length,
    noGps: dives.filter((d) => d.lat === null && d.siteLat === null).length,
    deepest: pick((a, b) => (b.maxDepth ?? 0) - (a.maxDepth ?? 0), (d) => d.maxDepth !== null),
    longest: pick((a, b) => (b.durationSec ?? 0) - (a.durationSec ?? 0), (d) => d.durationSec !== null),
    coldest: pick((a, b) => (a.tempMin ?? 99) - (b.tempMin ?? 99), (d) => d.tempMin !== null),
    warmest: pick((a, b) => (b.tempMin ?? -99) - (a.tempMin ?? -99), (d) => d.tempMin !== null),
    fastest: pick((a, b) => (b.maxAscentRate ?? 0) - (a.maxAscentRate ?? 0), (d) => d.maxAscentRate !== null),
    withAlarm,
    withFast,
    last10Fast,
    last10Count: last10.length,
    last: dives.length ? dives[dives.length - 1] : null,
    trip: latestTrip(dives),
  };
}

export type Stats = ReturnType<typeof computeStats>;
