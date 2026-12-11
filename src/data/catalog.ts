import { lang, tr } from '@/i18n';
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
  /** Other names, e.g. "Lankan Paradise Manta Point". */
  aliases: string[];
};

type Dataset = {
  v: number;
  generated: string;
  source: string;
  countries: Record<string, string>;
  sites: [string, string, number, number, string, string, number | null, (0 | 1)?, string?][];
};

export type CatalogInfo = { count: number; generated: string; source: string };

let cache: { sites: CatalogSite[]; info: CatalogInfo; countries: Record<string, string> } | null = null;

function load() {
  if (!cache) {
    const data = require('./diveSites.json') as Dataset;
    const sites = data.sites.map(([id, name, lat, lon, cc, type, maxDepth, diveSite, aliases]) => ({
      id,
      name,
      lat,
      lon,
      cc,
      country: enCountry(cc) ?? data.countries[cc] ?? null,
      type,
      maxDepth,
      diveSite: diveSite !== 0,
      aliases: aliases ? aliases.split('|') : [],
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

let countriesEn: Record<string, string> | null = null;

/** English country name when the app is in English (the catalog has Polish ones). */
function enCountry(cc: string): string | null {
  if (lang !== 'en') return null;
  countriesEn ??= require('./countries_en.json') as Record<string, string>;
  return countriesEn[cc] ?? null;
}

export function countryName(cc: string | null | undefined): string | null {
  return cc ? (enCountry(cc) ?? load().countries[cc] ?? null) : null;
}

let byName: Map<string, string> | null = null;

/** ISO code for a country name as stored in the catalog ("Malediwy" → "MV"). */
export function countryCodeByName(name: string | null | undefined): string | null {
  if (!name) return null;
  if (!byName) {
    byName = new Map();
    for (const [cc, n] of Object.entries(load().countries)) byName.set(normalizeName(n), cc);
    const en = require('./countries_en.json') as Record<string, string>;
    for (const [cc, n] of Object.entries(en)) if (!byName.has(normalizeName(n))) byName.set(normalizeName(n), cc);
  }
  return byName.get(normalizeName(name)) ?? null;
}

/**
 * Where a catalog site comes from, shown when it is not an OpenStreetMap dive
 * site (named reefs and wrecks that may be one, Wikidata, GeoNames).
 */
export function sourceLabel(site: Pick<CatalogSite, 'id' | 'diveSite'>): string | null {
  const p = site.id[0];
  if (p === 'q') return 'Wikidata';
  if (p === 'g') return 'GeoNames';
  if (p === 'x') return null;
  return site.diveSite ? null : 'OSM';
}

export function typeLabel(type: string): string | null {
  return { w: tr('wrak'), r: tr('rafa'), c: tr('jaskinia'), s: tr('z brzegu') }[type] ?? null;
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

/** Letters that Unicode does not decompose into a base letter and an accent. */
const FOLD: Record<string, string> = { ł: 'l', Ł: 'l', ø: 'o', Ø: 'o', đ: 'd', Đ: 'd', ß: 'ss', æ: 'ae', Æ: 'ae', œ: 'oe', Œ: 'oe', ı: 'i' };

/** Lowercase, no diacritics, single spaces. */
export function normalizeName(s: string): string {
  return s
    .replace(/[łŁøØđĐßæÆœŒı]/g, (c) => FOLD[c])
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
const prepared = new Map<string, { norm: string; tokens: string[] }>();

/** Normalized form and tokens of a name, cached (catalog names repeat in every search). */
function prepare(name: string) {
  let p = prepared.get(name);
  if (!p) {
    p = { norm: normalizeName(name), tokens: [...new Set(tokens(name))] };
    prepared.set(name, p);
  }
  return p;
}

export function nameScore(query: string, candidate: string): number {
  const pq = prepare(query);
  const pc = prepare(candidate);
  const nq = pq.norm;
  const nc = pc.norm;
  if (!nq || !nc) return 0;
  if (nq === nc) return 1;
  const tq = pq.tokens;
  const tc = pc.tokens;
  // Quick reject: no shared word and no substring match possible.
  if (!(nq.length >= 4 && nc.includes(nq)) && !tq.some((t) => tc.includes(t))) return 0;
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
    let score = nameScore(q, s.name);
    for (const alias of s.aliases) score = Math.max(score, nameScore(q, alias));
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

let countryNames: { norm: string; words: string[]; cc: string }[] | null = null;

/** Every country name, Polish and English, normalized and split into words. */
function allCountryNames() {
  if (!countryNames) {
    const en = require('./countries_en.json') as Record<string, string>;
    const out: { norm: string; words: string[]; cc: string }[] = [];
    for (const list of [load().countries, en]) {
      for (const [cc, n] of Object.entries(list)) {
        const norm = normalizeName(n);
        if (norm) out.push({ norm, words: norm.split(' '), cc });
      }
    }
    // Longer names first: „Arabia Saudyjska” before a one-word match.
    countryNames = out.sort((a, b) => b.words.length - a.words.length);
  }
  return countryNames;
}

/** Does a word stand for this country word, also bent in Polish („Egipcie” = Egipt, „Malediwach” = Malediwy)? */
function wordIsCountry(word: string, country: string): boolean {
  if (word === country) return true;
  if (word.length < 4 || country.length < 4) return false;
  let common = 0;
  while (common < word.length && common < country.length && word[common] === country[common]) common++;
  return common >= Math.max(4, country.length - 2) && word.length - common <= 4;
}

/**
 * Split a free name („Manta Point Malediwy”, „wrak w Egipcie”) into a country
 * (Polish or English name, any word or words of it) and the remaining words.
 */
export function splitCountry(text: string): { cc: string | null; rest: string } {
  const words = normalizeName(text).split(' ').filter(Boolean);
  for (const c of allCountryNames()) {
    const n = c.words.length;
    for (let i = 0; i + n <= words.length; i++) {
      if (c.words.every((w, k) => wordIsCountry(words[i + k], w))) {
        return { cc: c.cc, rest: [...words.slice(0, i), ...words.slice(i + n)].join(' ') };
      }
    }
  }
  return { cc: null, rest: words.join(' ') };
}
