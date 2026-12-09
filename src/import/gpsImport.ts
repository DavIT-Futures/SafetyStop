import { tr } from '@/i18n';
/**
 * GPS and dive-site import from other sources, matched to dives by time:
 * - Google Maps Timeline export (Android on-device "Timeline.json", iPhone
 *   export, Google Takeout Records.json / Semantic Location History)
 * - UDDF (most dive log apps, Subsurface export, DiverLog desktop via converters)
 * - Subsurface XML (.ssrf / .xml)
 * - positions saved in this app on the boat
 *
 * Dive times are the computer's local wall-clock time without a time zone, so
 * every timestamp here is turned into local wall-clock time too.
 */

export type Fix = {
  /** Local wall-clock time "YYYY-MM-DDTHH:MM:SS". */
  at: string;
  lat: number | null;
  lon: number | null;
  siteName?: string | null;
  region?: string | null;
  /** True when the record is the dive itself (UDDF, Subsurface), not a phone position. */
  isDive?: boolean;
};

export type ImportKind = 'timeline' | 'uddf' | 'subsurface';
export type ParsedImport = { kind: ImportKind; label: string; fixes: Fix[] };

export type DiveForMatch = { id: number; datetime: string | null; durationSec: number | null; lat: number | null; siteId: number | null };
export type MatchResult = { diveId: number; datetime: string; fix: Fix; minutesOff: number };

const wallMs = (wall: string) => Date.parse(wall.slice(0, 19) + 'Z');
const fromMs = (ms: number) => new Date(ms).toISOString().slice(0, 19);

/**
 * "2024-03-01T10:00:00.000+05:00" → "2024-03-01T10:00:00" (time where it happened).
 * UTC times ("…Z", milliseconds) have no zone: estimate it from the longitude
 * (15° per hour), good to about an hour, which the matching tolerance absorbs.
 */
export function toWall(time: string | number, lon: number | null, offsetMinutes?: number | null): string | null {
  if (typeof time === 'number' || /^\d{10,13}$/.test(String(time))) {
    const n = Number(time);
    const ms = n < 1e12 ? n * 1000 : n;
    return fromMs(ms + (offsetMinutes ?? (lon !== null ? Math.round(lon / 15) * 60 : 0)) * 60000);
  }
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2})?)(?:\.\d+)?\s*(Z|[+-]\d{2}:?\d{2})?$/.exec(String(time).trim());
  if (!m) return null;
  const wall = `${m[1]}T${m[2].length === 5 ? m[2] + ':00' : m[2]}`;
  if (!m[3]) return wall; // already local
  if (m[3] !== 'Z' && offsetMinutes == null) return wall;
  const sign = m[3] === 'Z' ? 0 : m[3][0] === '-' ? -1 : 1;
  const digits = m[3].replace(/[^0-9]/g, '');
  const given = m[3] === 'Z' ? 0 : sign * (Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2)));
  const utc = wallMs(wall) - given * 60000;
  const off = offsetMinutes ?? (lon !== null ? Math.round(lon / 15) * 60 : 0);
  return fromMs(utc + off * 60000);
}

/** "4.2799°, 73.5571°", "geo:4.2799,73.5571", {latitudeE7, longitudeE7}, {lat, lng}. */
function parseCoord(v: unknown): { lat: number; lon: number } | null {
  if (!v) return null;
  if (typeof v === 'string') {
    const m = /(-?\d{1,3}(?:\.\d+)?)°?\s*,\s*(-?\d{1,3}(?:\.\d+)?)°?/.exec(v);
    if (!m) return null;
    const lat = Number(m[1]);
    const lon = Number(m[2]);
    return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat !== 0 || lon !== 0) ? { lat, lon } : null;
  }
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if (typeof o.latitudeE7 === 'number' && typeof o.longitudeE7 === 'number') return { lat: o.latitudeE7 / 1e7, lon: o.longitudeE7 / 1e7 };
    if (typeof o.latE7 === 'number' && typeof o.lngE7 === 'number') return { lat: o.latE7 / 1e7, lon: o.lngE7 / 1e7 };
    for (const k of ['latLng', 'LatLng', 'point', 'placeLocation', 'location']) {
      if (k in o) {
        const c = parseCoord(o[k]);
        if (c) return c;
      }
    }
  }
  return null;
}

const TIME_KEYS = ['time', 'timestamp', 'startTime', 'endTime', 'startTimestamp', 'endTimestamp', 'timestampMs'];

/** Walks any Google location-history JSON and collects timed positions. */
export function parseTimeline(json: unknown): Fix[] {
  const fixes: Fix[] = [];
  const seen = new Set<string>();
  const push = (time: unknown, c: { lat: number; lon: number }, offset?: number | null) => {
    if (time === undefined || time === null || time === '') return;
    const at = toWall(time as string | number, c.lon, offset);
    if (!at) return;
    const key = `${at}|${c.lat.toFixed(5)}|${c.lon.toFixed(5)}`;
    if (seen.has(key)) return;
    seen.add(key);
    fixes.push({ at, lat: c.lat, lon: c.lon });
  };

  type Ctx = { start?: unknown; end?: unknown; offset?: number | null };
  const walk = (node: unknown, ctx: Ctx, depth: number) => {
    if (depth > 12 || node === null || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const x of node) walk(x, ctx, depth + 1);
      return;
    }
    const o = node as Record<string, unknown>;
    const own: Ctx = { ...ctx };
    if (typeof o.startTimeTimezoneUtcOffsetMinutes === 'number') own.offset = o.startTimeTimezoneUtcOffsetMinutes;
    const dur = o.duration as Record<string, unknown> | undefined;
    if (o.startTime || o.startTimestamp || dur?.startTimestamp) {
      own.start = o.startTime ?? o.startTimestamp ?? dur?.startTimestamp;
      own.end = o.endTime ?? o.endTimestamp ?? dur?.endTimestamp;
    }

    // A position directly on this object?
    const direct =
      typeof o.latitudeE7 === 'number' ? parseCoord(o) : parseCoord(o.point ?? o.LatLng ?? o.latLng ?? o.placeLocation ?? null);
    if (direct) {
      const ownTimes = TIME_KEYS.map((k) => o[k]).filter((t) => t !== undefined && t !== null);
      if (ownTimes.length) {
        for (const t of ownTimes) push(t, direct, own.offset);
      } else if (typeof o.durationMinutesOffsetFromStartTime === 'string' || typeof o.durationMinutesOffsetFromStartTime === 'number') {
        const base = own.start ? toWall(own.start as string, direct.lon, own.offset) : null;
        if (base) push(fromMs(wallMs(base) + Number(o.durationMinutesOffsetFromStartTime) * 60000), direct, null);
      } else {
        push(own.start, direct, own.offset);
        push(own.end, direct, own.offset);
      }
    }
    // Start and end of a movement: each at its own time.
    for (const k of ['start', 'end', 'startLocation', 'endLocation']) {
      const v = o[k];
      if (!v || (typeof v !== 'string' && typeof v !== 'object')) continue;
      const c = parseCoord(v);
      if (c) push(k.startsWith('start') ? own.start : own.end, c, own.offset);
    }
    for (const [k, v] of Object.entries(o)) {
      if (!v || typeof v !== 'object' || ['point', 'latLng', 'LatLng', 'start', 'end', 'startLocation', 'endLocation'].includes(k)) continue;
      walk(v, own, depth + 1);
    }
  };
  walk(json, {}, 0);
  return fixes.sort((a, b) => a.at.localeCompare(b.at));
}

const xmlText = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
const tag = (xml: string, name: string) => {
  const m = new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, 'i').exec(xml);
  return m ? xmlText(m[1]) : null;
};
const attr = (el: string, name: string) => {
  const m = new RegExp(`\\b${name}\\s*=\\s*(["'])(.*?)\\1`, 'i').exec(el);
  return m ? xmlText(m[2]) : null;
};
const num = (s: string | null) => (s !== null && s !== '' && Number.isFinite(Number(s)) ? Number(s) : null);

/** UDDF: dive sites with geography, dives linking to them. */
export function parseUddf(xml: string): Fix[] {
  const sites = new Map<string, { name: string | null; lat: number | null; lon: number | null; region: string | null }>();
  for (const m of xml.matchAll(/<site\b([^>]*)>([\s\S]*?)<\/site>/gi)) {
    const id = attr(m[1], 'id');
    if (!id) continue;
    const body = m[2];
    const geo = tag(body, 'geography') !== null ? (/<geography\b[^>]*>([\s\S]*?)<\/geography>/i.exec(body)?.[1] ?? '') : '';
    sites.set(id, {
      name: tag(body, 'name'),
      lat: num(tag(geo, 'latitude')),
      lon: num(tag(geo, 'longitude')),
      region: [tag(geo, 'location'), tag(geo, 'province'), tag(geo, 'country')].filter(Boolean).join(', ') || null,
    });
  }
  const fixes: Fix[] = [];
  for (const m of xml.matchAll(/<dive\b([^>]*)>([\s\S]*?)<\/dive>/gi)) {
    const body = m[2];
    const dt = tag(body, 'datetime');
    const at = dt ? toWall(dt, null) : null;
    if (!at) continue;
    let site = null as ReturnType<typeof sites.get> | null;
    for (const l of body.matchAll(/<link\b([^>]*)\/?>/gi)) {
      const ref = attr(l[1], 'ref');
      if (ref && sites.has(ref)) {
        site = sites.get(ref)!;
        break;
      }
    }
    if (!site) continue;
    fixes.push({ at, lat: site.lat, lon: site.lon, siteName: site.name, region: site.region, isDive: true });
  }
  return fixes;
}

/** Subsurface XML: <site uuid name gps> and <dive date time divesiteid>, or older <location gps>. */
export function parseSubsurface(xml: string): Fix[] {
  const sites = new Map<string, { name: string | null; lat: number | null; lon: number | null }>();
  for (const m of xml.matchAll(/<site\b([^>]*?)\/?>/gi)) {
    const uuid = attr(m[1], 'uuid');
    if (!uuid) continue;
    const gps = attr(m[1], 'gps')?.split(/\s+/).map(Number);
    sites.set(uuid.toLowerCase().replace(/^0+/, ''), {
      name: attr(m[1], 'name'),
      lat: gps && Number.isFinite(gps[0]) ? gps[0] : null,
      lon: gps && Number.isFinite(gps[1]) ? gps[1] : null,
    });
  }
  const fixes: Fix[] = [];
  for (const m of xml.matchAll(/<dive\b([^>]*)>([\s\S]*?)<\/dive>/gi)) {
    const date = attr(m[1], 'date');
    const time = attr(m[1], 'time') ?? '00:00:00';
    if (!date) continue;
    const at = toWall(`${date}T${time}`, null);
    if (!at) continue;
    const siteId = attr(m[1], 'divesiteid')?.toLowerCase().replace(/^0+/, '');
    let site = siteId ? (sites.get(siteId) ?? null) : null;
    if (!site) {
      const loc = /<location\b([^>]*)>([\s\S]*?)<\/location>/i.exec(m[2]);
      if (loc) {
        const gps = attr(loc[1], 'gps')?.split(/\s+/).map(Number);
        site = { name: xmlText(loc[2]) || null, lat: gps?.[0] ?? null, lon: gps?.[1] ?? null };
      }
    }
    if (!site || (!site.name && site.lat === null)) continue;
    fixes.push({ at, lat: site.lat, lon: site.lon, siteName: site.name, isDive: true });
  }
  return fixes;
}

/** Detects the format of an imported file and parses it. */
export function parseImport(text: string, fileName: string): ParsedImport {
  const head = text.slice(0, 4000);
  if (/<uddf\b/i.test(head)) return { kind: 'uddf', label: 'UDDF', fixes: parseUddf(text) };
  if (/<divelog\b/i.test(head) || /\.ssrf$/i.test(fileName)) return { kind: 'subsurface', label: 'Subsurface', fixes: parseSubsurface(text) };
  const trimmed = text.trimStart();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error(tr('Plik JSON jest uszkodzony albo niepełny.'));
    }
    return { kind: 'timeline', label: tr('Oś czasu Google'), fixes: parseTimeline(json) };
  }
  if (/^FSH\|/m.test(head)) {
    throw new Error(tr('To plik DL7/ZXU z DiverLog na komputerze. Ten format nie zawiera współrzędnych miejsc: wyeksportuj UDDF albo użyj Osi czasu Google.'));
  }
  throw new Error(tr('Nieznany format. Obsługiwane: Oś czasu Google (JSON), UDDF, Subsurface XML.'));
}

/**
 * Pairs dives with the closest fix in time. A phone position counts when it is
 * within the dive or up to `toleranceMin` before/after it; a dive record from
 * another log must start within 15 minutes of ours.
 */
export function matchFixes(dives: DiveForMatch[], fixes: Fix[], toleranceMin = 90): MatchResult[] {
  const sorted = fixes.map((f) => ({ f, ms: wallMs(f.at) })).filter((x) => Number.isFinite(x.ms)).sort((a, b) => a.ms - b.ms);
  if (!sorted.length) return [];
  const lowerBound = (ms: number) => {
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sorted[mid].ms < ms) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const out: MatchResult[] = [];
  for (const d of dives) {
    if (!d.datetime) continue;
    const start = wallMs(d.datetime);
    const end = start + (d.durationSec ?? 0) * 1000;
    const tol = toleranceMin * 60000;
    let best: { f: Fix; off: number } | null = null;
    for (let i = lowerBound(start - tol); i < sorted.length && sorted[i].ms <= end + tol; i++) {
      const { f, ms } = sorted[i];
      const off = f.isDive ? Math.abs(ms - start) : ms < start ? start - ms : ms > end ? ms - end : 0;
      if (f.isDive && off > 15 * 60000) continue;
      if (!best || off < best.off) best = { f, off };
    }
    if (best) out.push({ diveId: d.id, datetime: d.datetime, fix: best.f, minutesOff: Math.round(best.off / 60000) });
  }
  return out;
}
