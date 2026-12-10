import { lang } from '@/i18n';

import { countryName, normalizeName } from '@/data/catalog';

/**
 * Online place search (Photon by komoot over OpenStreetMap data, ODbL), used
 * only when the user asks for it: places outside the dive-site databases,
 * e.g. a spot known by a local name. Ids look like "web:N123" (OSM node 123).
 */
export type WebPlace = {
  id: string;
  name: string;
  lat: number;
  lon: number;
  cc: string;
  country: string | null;
  /** What OSM says it is, e.g. "natural=reef" or "place=island". */
  what: string;
  /** City, island or region, when known. */
  area: string | null;
};

export const WEB_ATTRIBUTION = 'Photon (komoot) · © OpenStreetMap contributors (ODbL)';

const PHOTON = 'https://photon.komoot.io/api/';

type Feature = {
  geometry: { coordinates: [number, number] };
  properties: {
    osm_type?: string;
    osm_id?: number;
    osm_key?: string;
    osm_value?: string;
    name?: string;
    countrycode?: string;
    country?: string;
    city?: string;
    state?: string;
    county?: string;
  };
};

/** Places matching a name, closer first when the position is known. */
export async function searchWeb(query: string, near?: { lat: number; lon: number } | null, limit = 10): Promise<WebPlace[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const params = new URLSearchParams({ q, limit: String(limit), lang: lang === 'en' ? 'en' : 'default' });
  if (near) {
    params.set('lat', String(near.lat));
    params.set('lon', String(near.lon));
  }
  const res = await fetch(`${PHOTON}?${params}`, { headers: { 'User-Agent': 'SafetyStop dive log (github.com/DavIT-Futures/SafetyStop)' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as { features?: Feature[] };
  const seen = new Set<string>();
  const out: WebPlace[] = [];
  for (const f of data.features ?? []) {
    const p = f.properties;
    const [lon, lat] = f.geometry?.coordinates ?? [];
    if (!p.name || typeof lat !== 'number' || typeof lon !== 'number') continue;
    const id = `web:${p.osm_type ?? ''}${p.osm_id ?? `${lat},${lon}`}`;
    const key = `${normalizeName(p.name)}|${lat.toFixed(3)}|${lon.toFixed(3)}`;
    if (seen.has(id) || seen.has(key)) continue;
    seen.add(id);
    seen.add(key);
    const cc = (p.countrycode ?? '').toUpperCase();
    out.push({
      id,
      name: p.name,
      lat,
      lon,
      cc,
      country: countryName(cc) ?? p.country ?? null,
      what: p.osm_key && p.osm_value ? `${p.osm_key}=${p.osm_value}` : '',
      area: [p.city, p.county, p.state].find((x) => x && x !== p.name) ?? null,
    });
  }
  return out;
}
