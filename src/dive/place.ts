import { CatalogSite, countryCodeByName, nearestCatalog, searchCatalog } from '@/data/catalog';
import { distanceKm } from '@/dive/analysis';

/**
 * Country named by a site's data: its country code, or the last part of its
 * region that is a country name ("Hurghada, Red Sea, Egypt" → "EG").
 */
export function regionCountry(region?: string | null, country?: string | null): string | null {
  if (country && /^[A-Za-z]{2}$/.test(country.trim())) return country.trim().toUpperCase();
  const parts = [country, ...(region ?? '').split(',').reverse()].map((p) => p?.trim()).filter(Boolean) as string[];
  for (const p of parts) {
    const cc = countryCodeByName(p);
    if (cc) return cc;
  }
  return null;
}

const gpsCache = new Map<string, string | null>();

/** Country at a GPS position: the nearest catalog site within 150 km (null at open sea or far inland). */
export function gpsCountry(lat: number, lon: number): string | null {
  const key = `${lat.toFixed(1)},${lon.toFixed(1)}`;
  let cc = gpsCache.get(key);
  if (cc === undefined) {
    cc = nearestCatalog({ lat, lon }, 5, 150).find((n) => n.item.cc)?.item.cc ?? null;
    gpsCache.set(key, cc);
  }
  return cc;
}

/** The GPS points to another country than the site says (e.g. "Yolanda Reef, Egypt" with GPS in the USA). */
export function placeConflict(p: { lat: number | null; lon: number | null; region?: string | null; country?: string | null }): { gps: string; expected: string } | null {
  if (p.lat === null || p.lon === null) return null;
  const expected = regionCountry(p.region, p.country);
  if (!expected) return null;
  const gps = gpsCountry(p.lat, p.lon);
  return gps && gps !== expected ? { gps, expected } : null;
}

export type ImportedPlace = {
  lat: number | null;
  lon: number | null;
  /** Country of the site, when known. */
  cc: string | null;
  /** Catalog site with this name in the right country, used when the GPS was wrong or missing. */
  catalog: CatalogSite | null;
  /** The imported GPS was dropped as wrong. */
  dropped: boolean;
};

/**
 * Checks the GPS of an imported dive against its site name and country.
 * A position in another country than the site (or thousands of km from the
 * only dive site of that name) is dropped, and the site is taken from the
 * world catalog when the name matches there.
 */
export function checkImportedPlace(p: { siteName: string | null; region: string | null; lat: number | null; lon: number | null }): ImportedPlace {
  const expected = regionCountry(p.region);
  const byName = p.siteName && p.siteName.trim().length >= 3 ? searchCatalog(p.siteName, { limit: 20, minScore: 0.85 }) : [];
  const inCountry = expected ? byName.filter((m) => m.item.cc === expected) : [];
  let dropped = false;
  if (p.lat !== null && p.lon !== null) {
    const pos = { lat: p.lat, lon: p.lon };
    const gcc = gpsCountry(p.lat, p.lon);
    const minKm = (list: typeof byName) => Math.min(...list.map((m) => distanceKm(pos, { lat: m.item.lat, lon: m.item.lon })));
    if (expected && gcc && gcc !== expected) dropped = true;
    else if (expected && !gcc && inCountry.length && minKm(inCountry) > 300) dropped = true;
    else if (!expected && !gcc) {
      const exact = byName.filter((m) => m.score >= 0.95);
      if (exact.length && minKm(exact) > 1000) dropped = true;
    }
  }
  const exact = byName.filter((m) => m.score >= 0.95);
  const catalog =
    dropped || p.lat === null
      ? (inCountry[0]?.item ?? (dropped && !expected && exact.length === 1 ? exact[0].item : null))
      : null;
  return {
    lat: dropped ? null : p.lat,
    lon: dropped ? null : p.lon,
    cc: expected ?? catalog?.cc ?? (p.lat !== null && p.lon !== null && !dropped ? gpsCountry(p.lat, p.lon) : null) ?? null,
    catalog,
    dropped,
  };
}
