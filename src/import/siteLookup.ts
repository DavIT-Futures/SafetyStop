import * as Location from 'expo-location';

import { normalizeName, searchCatalog } from '@/data/catalog';
import { searchWeb } from '@/data/web';
import type { DiveTime, Site } from '@/db/database';
import { distanceKm } from '@/dive/analysis';
import { gpsCountry, regionCountry } from '@/dive/place';

/** A position found for a site that has a name but no GPS. */
export type SiteProposal = {
  site: Site;
  lat: number;
  lon: number;
  label: string;
  source: 'catalog' | 'maps' | 'web';
  catalogId: string | null;
  cc: string | null;
  /** Distance from where the same trip's other dives were, if known. */
  kmFromTrip: number | null;
  /** Safe to apply without looking (exact name, near the trip). */
  confident: boolean;
};

const wallMs = (w: string) => Date.parse(w.slice(0, 19) + 'Z');

/** Where the user was around this site's dives: the closest-in-time dive with GPS (within 3 days). */
function tripHint(site: Site, dives: DiveTime[]): { lat: number; lon: number } | null {
  const own = dives.filter((d) => d.siteId === site.id && d.datetime);
  let best: { d: DiveTime; dt: number } | null = null;
  for (const o of own) {
    for (const d of dives) {
      if (d.lat === null || d.lon === null || !d.datetime || d.siteId === site.id) continue;
      const dt = Math.abs(wallMs(d.datetime) - wallMs(o.datetime!));
      if (dt <= 3 * 86400000 && (!best || dt < best.dt)) best = { d, dt };
    }
  }
  return best ? { lat: best.d.lat!, lon: best.d.lon! } : null;
}

/**
 * For each site without GPS: the world catalog by name (helped by the region
 * and by where the trip's other dives were), then the phone's map search.
 */
export async function proposeSitePositions(sites: Site[], dives: DiveTime[]): Promise<SiteProposal[]> {
  const out: SiteProposal[] = [];
  for (const site of sites) {
    if (site.lat !== null || !site.name.trim()) continue;
    const hint = tripHint(site, dives);
    const region = normalizeName(site.region ?? '');
    // The country the site is in, when its data says so: results in other countries are wrong ("Yolanda" in the USA for a reef in Egypt).
    const cc = regionCountry(site.region, site.country);
    const sameCountry = (lat: number, lon: number, resultCc?: string | null) => {
      if (!cc) return true;
      const other = resultCc || gpsCountry(lat, lon);
      return !other || other === cc;
    };
    const found = searchCatalog(site.name, { near: hint, limit: 8, minScore: 0.6 })
      .map((m) => {
        const km = hint ? distanceKm(hint, { lat: m.item.lat, lon: m.item.lon }) : null;
        const countryMatch = (!!cc && m.item.cc === cc) || (!!m.item.country && region.includes(normalizeName(m.item.country)));
        const rank = m.score + (countryMatch ? 0.25 : 0) - (km !== null ? Math.min(0.5, km / 400) : 0);
        return { m, km, countryMatch, rank };
      })
      .filter((x) => !cc || !x.m.item.cc || x.m.item.cc === cc)
      .sort((a, b) => b.rank - a.rank)[0];
    if (found && (found.km === null ? found.countryMatch || found.m.score >= 0.9 : found.km < 500)) {
      out.push({
        site,
        lat: found.m.item.lat,
        lon: found.m.item.lon,
        label: [found.m.item.name, found.m.item.country].filter(Boolean).join(', '),
        source: 'catalog',
        catalogId: found.m.item.id,
        cc: found.m.item.cc || null,
        kmFromTrip: found.km,
        confident: found.m.score >= 0.85 && (found.km !== null ? found.km < 150 : found.countryMatch),
      });
      continue;
    }
    let placed = false;
    try {
      const results = await Location.geocodeAsync([site.name, site.region].filter(Boolean).join(', '));
      const r = results
        .filter((x) => sameCountry(x.latitude, x.longitude))
        .map((x) => ({ x, km: hint ? distanceKm(hint, { lat: x.latitude, lon: x.longitude }) : null }))
        .sort((a, b) => (a.km ?? 0) - (b.km ?? 0))[0];
      if (r && (r.km === null || r.km < 500)) {
        out.push({
          site,
          lat: r.x.latitude,
          lon: r.x.longitude,
          label: `mapy: ${[site.name, site.region].filter(Boolean).join(', ')}`,
          source: 'maps',
          catalogId: null,
          cc: null,
          kmFromTrip: r.km,
          confident: false,
        });
        placed = true;
      }
    } catch {
      // Offline or no geocoder: try the online search below.
    }
    if (placed) continue;
    try {
      // Fallback: OpenStreetMap search online (Photon), for places outside the dive-site databases.
      const r = (await searchWeb([site.name, site.region].filter(Boolean).join(', '), hint, 5))
        .filter((x) => sameCountry(x.lat, x.lon, x.cc))
        .map((x) => ({ x, km: hint ? distanceKm(hint, x) : null }))
        .sort((a, b) => (a.km ?? 0) - (b.km ?? 0))[0];
      if (r && (r.km === null || r.km < 500)) {
        out.push({
          site,
          lat: r.x.lat,
          lon: r.x.lon,
          label: [r.x.name, r.x.area, r.x.country].filter(Boolean).join(', '),
          source: 'web',
          catalogId: null,
          cc: r.x.cc || null,
          kmFromTrip: r.km,
          confident: false,
        });
      }
    } catch {
      // Offline: leave it for manual placement.
    }
  }
  return out;
}
