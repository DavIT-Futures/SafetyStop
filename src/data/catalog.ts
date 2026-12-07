/**
 * World dive-site catalog bundled with the app (built from OpenStreetMap by
 * scripts/build_dive_sites.py). Loaded lazily on first use.
 */

export type CatalogSite = {
  id: string;
  name: string;
  lat: number;
  lon: number;
  /** ISO country code, '' if unknown (open sea). */
  cc: string;
  country: string | null;
  /** 'w' wreck, 'r' reef, 'c' cave, 's' shore, '' unknown */
  type: string;
  maxDepth: number | null;
  /** Tagged as a dive site in OSM; false = named reef or wreck that may be one. */
  diveSite: boolean;
};

type Dataset = {
  v: number;
  generated: string;
  source: string;
  countries: Record<string, string>;
  sites: [string, string, number, number, string, string, number | null, (0 | 1)?][];
};

export type CatalogInfo = { count: number; generated: string; source: string };

let cache: { sites: CatalogSite[]; info: CatalogInfo; countries: Record<string, string> } | null = null;

function load() {
  if (!cache) {
    const data = require('./diveSites.json') as Dataset;
    const sites = data.sites.map(([id, name, lat, lon, cc, type, maxDepth, diveSite]) => ({
      id,
      name,
      lat,
      lon,
      cc,
      country: data.countries[cc] ?? null,
      type,
      maxDepth,
      diveSite: diveSite !== 0,
    }));
    cache = { sites, countries: data.countries, info: { count: sites.length, generated: data.generated, source: data.source } };
  }
  return cache;
}

export function catalogInfo(): CatalogInfo {
  return load().info;
}

export function allCatalogSites(): CatalogSite[] {
  return load().sites;
}

export function countryName(cc: string | null | undefined): string | null {
  return cc ? (load().countries[cc] ?? null) : null;
}

export function typeLabel(type: string): string | null {
  return { w: 'wrak', r: 'rafa', c: 'jaskinia', s: 'z brzegu' }[type] ?? null;
}

/** Fast distance in km, good enough below a few hundred km. */
function approxKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const x = ((lon2 - lon1) * Math.PI) / 180 * Math.cos((((lat1 + lat2) / 2) * Math.PI) / 180);
  const y = ((lat2 - lat1) * Math.PI) / 180;
  return Math.sqrt(x * x + y * y) * 6371;
}

export type Nearby<T> = { item: T; km: number };

export function nearestCatalog(pos: { lat: number; lon: number }, limit = 10, maxKm = 50): Nearby<CatalogSite>[] {
  const out: Nearby<CatalogSite>[] = [];
  for (const s of load().sites) {
    if (Math.abs(s.lat - pos.lat) > maxKm / 100) continue; // 1° ≈ 111 km
    const km = approxKm(pos.lat, pos.lon, s.lat, s.lon);
    if (km <= maxKm) out.push({ item: s, km });
  }
  // Real dive sites first when distances are similar (500 m bonus).
  const key = (n: Nearby<CatalogSite>) => n.km - (n.item.diveSite ? 0.5 : 0);
  return out.sort((a, b) => key(a) - key(b)).slice(0, limit);
}

/** Lowercase, no diacritics, single spaces. */
export function normalizeName(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const STOP_WORDS = new Set(['the', 'point', 'reef', 'dive', 'site', 'thila', 'giri', 'kandu', 'faru', 'wreck', 'of', 'a']);

function tokens(s: string): string[] {
  return normalizeName(s)
    .split(' ')
    .filter((t) => t.length > 1);
}

/**
 * 0..1 similarity of a typed name to a catalog name. Asymmetric on purpose:
 * the catalog name may be more specific ("Emmadi Giri (Manta Point)" for
 * "Manta Point"), but words of the query missing from the catalog name count
 * against it ("Lankan Manta Point" is not just any "Manta Point").
 * Generic words (reef, point, thila…) weigh less.
 */
export function nameScore(query: string, candidate: string): number {
  const nq = normalizeName(query);
  const nc = normalizeName(candidate);
  if (!nq || !nc) return 0;
  if (nq === nc) return 1;
  const tq = [...new Set(tokens(query))];
  const tc = [...new Set(tokens(candidate))];
  const weight = (t: string) => (STOP_WORDS.has(t) ? 0.3 : 1);
  const sum = (ts: string[]) => ts.reduce((n, t) => n + weight(t), 0);
  const inCandidate = new Set(tc);
  const common = tq.filter((t) => inCandidate.has(t));
  const coverQuery = sum(common) / (sum(tq) || 1);
  const coverCandidate = sum(common) / (sum(tc) || 1);
  let score = coverQuery * (0.85 + 0.1 * coverCandidate);
  // Partly typed name: "thistle" → "SS Thistlegorm".
  if (nq.length >= 4 && nc.includes(nq)) score = Math.max(score, 0.7);
  return Math.min(score, 0.95);
}

/**
 * Catalog sites matching a name. With a position, closer matches rank higher
 * (a "Manta Point" in the Maldives beats one in Mexico when you are in Malé).
 */
export type Match = Nearby<CatalogSite> & { score: number };

export function searchCatalog(
  query: string,
  options: { near?: { lat: number; lon: number } | null; limit?: number; minScore?: number } = {},
): Match[] {
  const { near, limit = 20, minScore = 0.45 } = options;
  const q = query.trim();
  if (q.length < 2) return [];
  const scored: Match[] = [];
  for (const s of load().sites) {
    const score = nameScore(q, s.name);
    if (score < minScore) continue;
    const km = near ? approxKm(near.lat, near.lon, s.lat, s.lon) : NaN;
    scored.push({ item: s, km, score });
  }
  const rank = (x: Match) => x.score + (x.item.diveSite ? 0.05 : 0) - (Number.isFinite(x.km) ? Math.min(0.4, x.km / 5000) : 0);
  return scored.sort((a, b) => rank(b) - rank(a)).slice(0, limit);
}

export function catalogById(id: string): CatalogSite | null {
  return load().sites.find((s) => s.id === id) ?? null;
}
