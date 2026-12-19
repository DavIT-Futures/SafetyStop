/**
 * Small satellite map of the dive spot with the nearest island (or atoll,
 * village…) and its name, for the dive card picture and the PDF logbook.
 * Tiles: Esri World Imagery (kept on disk in the cache), names: Photon
 * reverse geocoding over OpenStreetMap. Works only online; without network
 * the map is simply left out.
 */
import { Directory, File, Paths } from 'expo-file-system';

import { lang } from '@/i18n';
import { distanceKm, layoutMap, type LatLon, type MapFrame, type Pt } from '@/share/mapLayout';

export const MAP_ATTRIBUTION = 'Esri, Maxar · © OpenStreetMap';

const TILE = (z: number, x: number, y: number) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
const UA = 'SafetyStop dive log (github.com/DavIT-Futures/SafetyStop)';

export type NearPlace = LatLon & { name: string; area: string | null };

export type PlaceMap = {
  w: number;
  h: number;
  tiles: { left: number; top: number; size: number; uri: string }[];
  dive: Pt;
  near: (Pt & { name: string }) | null;
  /** Atoll, region or island group of the nearest place, when OSM knows it. */
  area: string | null;
};

const withTimeout = <T>(p: Promise<T>, ms: number): Promise<T> =>
  Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);

type Feature = { geometry?: { coordinates?: [number, number] }; properties: { name?: string; state?: string; county?: string; city?: string; osm_value?: string } };

async function reverse(p: LatLon, tags: string[]): Promise<NearPlace | null> {
  const params = new URLSearchParams({ lat: String(p.lat), lon: String(p.lon), radius: '25', limit: '1', lang: lang === 'en' ? 'en' : 'default' });
  for (const t of tags) params.append('osm_tag', t);
  const res = await withTimeout(fetch(`https://photon.komoot.io/reverse?${params}`, { headers: { 'User-Agent': UA } }), 8000);
  if (!res.ok) return null;
  const data = (await res.json()) as { features?: Feature[] };
  const f = data.features?.[0];
  const [lon, lat] = f?.geometry?.coordinates ?? [];
  if (!f?.properties.name || typeof lat !== 'number' || typeof lon !== 'number') return null;
  const pr = f.properties;
  const area = [pr.county, pr.state].find((x) => x && x !== pr.name) ?? null;
  return { lat, lon, name: pr.name!, area };
}

const nearCache = new Map<string, Promise<NearPlace | null>>();

/** The nearest island or islet (else any named place) within 25 km. */
export function nearestIsland(p: LatLon): Promise<NearPlace | null> {
  const key = `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`;
  let hit = nearCache.get(key);
  if (!hit) {
    hit = (async () => {
      try {
        const island = await reverse(p, ['place:island', 'place:islet', 'place:archipelago']);
        if (island && distanceKm(p, island) <= 25) return island;
        const any = await reverse(p, ['place']);
        return any && distanceKm(p, any) <= 25 ? any : null;
      } catch {
        return null;
      }
    })();
    nearCache.set(key, hit);
    hit.then((v) => (v === null ? nearCache.delete(key) : undefined));
  }
  return hit;
}

let tileDir: Directory | null = null;
const tileMem = new Map<string, Promise<string | null>>();

/** One tile as a data URI (downloaded once, then read from the cache). */
function tileUri(z: number, x: number, y: number): Promise<string | null> {
  const key = `${z}-${x}-${y}`;
  let hit = tileMem.get(key);
  if (!hit) {
    hit = (async () => {
      try {
        if (!tileDir) {
          tileDir = new Directory(Paths.cache, 'maptiles');
          if (!tileDir.exists) tileDir.create({ intermediates: true, idempotent: true });
        }
        const file = new File(tileDir, `${key}.jpg`);
        if (!file.exists || !file.size) await withTimeout(File.downloadFileAsync(TILE(z, x, y), file, { idempotent: true, headers: { 'User-Agent': UA } }), 12000);
        return `data:image/jpeg;base64,${await file.base64()}`;
      } catch {
        return null;
      }
    })();
    tileMem.set(key, hit);
    hit.then((v) => {
      // keep memory small: the disk cache is enough for later
      if (v === null || tileMem.size > 64) tileMem.delete(key);
    });
  }
  return hit;
}

/**
 * The map for a dive spot in a frame of the given size, or null when it
 * can't be made (no network). The nearest island is fitted in when close.
 */
export async function placeMap(dive: LatLon, frame: MapFrame): Promise<PlaceMap | null> {
  const near = await nearestIsland(dive);
  const lay = layoutMap(dive, near, frame);
  const tiles = await Promise.all(lay.tiles.map(async (t) => ({ left: t.left, top: t.top, size: t.size, uri: await tileUri(t.z, t.x, t.y) })));
  const ok = tiles.filter((t): t is typeof t & { uri: string } => !!t.uri);
  if (!ok.length || ok.length < tiles.length / 2) return null;
  return {
    w: frame.w,
    h: frame.h,
    tiles: ok,
    dive: lay.dive,
    near: lay.near && near ? { ...lay.near, name: near.name } : null,
    area: near?.area ?? null,
  };
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Label position next to a point, kept inside the frame. */
export function labelAt(p: Pt, w: number, fontSize: number, text: string): { x: number; y: number; anchor: 'start' | 'end' } {
  const approx = text.length * fontSize * 0.58;
  const right = p.x + 10 + approx <= w - 6;
  return { x: right ? p.x + fontSize * 0.7 : p.x - fontSize * 0.7, y: p.y + fontSize * 0.35, anchor: right ? 'start' : 'end' };
}

/** The map's SVG content (in the frame's units) for the PDF (HTML). */
export function placeMapSvg(m: PlaceMap, siteName: string | null): string {
  const fs = 11;
  const tiles = m.tiles.map((t) => `<image href="${t.uri}" x="${t.left.toFixed(1)}" y="${t.top.toFixed(1)}" width="${(t.size + 0.6).toFixed(1)}" height="${(t.size + 0.6).toFixed(1)}"/>`).join('');
  const text = (x: number, y: number, s: string, size: number, anchor: string, weight = 700) =>
    `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" fill="#fff" stroke="#03202B" stroke-width="3" paint-order="stroke" stroke-linejoin="round">${esc(s)}</text>`;
  let near = '';
  if (m.near) {
    const l = labelAt(m.near, m.w, fs, m.near.name);
    near = `<circle cx="${m.near.x.toFixed(1)}" cy="${m.near.y.toFixed(1)}" r="3" fill="#fff" stroke="#03202B" stroke-width="1.5"/>${text(l.x, l.y, m.near.name, fs, l.anchor)}`;
  }
  const dive = `<circle cx="${m.dive.x}" cy="${m.dive.y}" r="6.5" fill="#FFB703" stroke="#03202B" stroke-width="2.5"/><circle cx="${m.dive.x}" cy="${m.dive.y}" r="2" fill="#03202B"/>`;
  const site = siteName && !m.near ? (() => { const l = labelAt(m.dive, m.w, fs, siteName); return text(l.x, l.y, siteName, fs, l.anchor); })() : '';
  const area = m.area ? text(6, m.h - 6, m.area, 9, 'start', 600) : '';
  const attr = `<text x="${m.w - 4}" y="${m.h - 4}" font-size="6" text-anchor="end" fill="#fff" opacity=".8">${esc(MAP_ATTRIBUTION)}</text>`;
  return `<rect width="${m.w}" height="${m.h}" fill="#0B3B4A"/>${tiles}${near}${site}${dive}${area}${attr}`;
}
