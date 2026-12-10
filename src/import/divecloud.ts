import { tr } from '@/i18n';
/**
 * DiverLog+ dives shared through DiveCloud (divecloud.net/…/shares/…):
 * a saved page (.mht / .html) or the share link itself. Each holds one dive
 * with the time according to the phone, the site name and its GPS position.
 */

export type DiveCloudDive = {
  /** Local time as DiverLog+ shows it (phone time), "YYYY-MM-DDTHH:MM:SS". */
  at: string;
  durationSec: number | null;
  maxDepth: number | null;
  siteName: string | null;
  region: string | null;
  lat: number | null;
  lon: number | null;
  memo: string | null;
  pdcNumber: number | null;
  model: string | null;
  source: string;
};

export type DiveForClock = { id: number; watch: string; durationSec: number | null; maxDepth: number | null };
export type DiveCloudMatch = { dive: DiveCloudDive; diveId: number; watch: string; offsetMin: number };

/** Decodes the HTML part of a Chrome "Save page" .mht file. */
export function htmlFromMht(text: string): string {
  if (!/^MIME-Version:/im.test(text.slice(0, 2000)) || !/Content-Type:\s*multipart\/related/i.test(text.slice(0, 4000))) return text;
  const boundary = /boundary="?([^"\r\n;]+)"?/i.exec(text)?.[1];
  const parts = boundary ? text.split(`--${boundary}`) : [text];
  const part = parts.find((p) => /Content-Type:\s*text\/html/i.test(p.slice(0, 600)));
  if (!part) return text;
  const split = part.search(/\r?\n\r?\n/);
  const headers = part.slice(0, split);
  const body = part.slice(split).replace(/^\r?\n\r?\n/, '');
  if (/Content-Transfer-Encoding:\s*quoted-printable/i.test(headers)) return decodeQuotedPrintable(body);
  if (/Content-Transfer-Encoding:\s*base64/i.test(headers)) return utf8(atob(body.replace(/\s+/g, '')));
  return body;
}

function decodeQuotedPrintable(s: string): string {
  const bytes = s.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
  return utf8(bytes);
}

/** Byte string (one char per byte) → UTF-8 text. */
function utf8(bytes: string): string {
  try {
    return decodeURIComponent(bytes.replace(/[\s\S]/g, (c) => '%' + c.charCodeAt(0).toString(16).padStart(2, '0')));
  } catch {
    return bytes;
  }
}

const clean = (s: string) =>
  s
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();

export function isDiveCloudPage(html: string): boolean {
  return /divecloud/i.test(html) && /PDC Model|Dive Date,\s*Time/i.test(html);
}

/** Reads the label/value table of a DiveCloud share page. */
export function parseDiveCloud(html: string, source: string): DiveCloudDive {
  const body = html.replace(/<!--[\s\S]*?-->/g, '');
  const fields = new Map<string, string>();
  for (const m of body.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>\s*<td\b[^>]*>([\s\S]*?)<\/td>/gi)) {
    const label = clean(m[1]).toLowerCase();
    if (label && !fields.has(label)) fields.set(label, clean(m[2]));
  }
  const get = (...names: string[]) => {
    for (const n of names) {
      const v = fields.get(n.toLowerCase());
      if (v) return v;
    }
    return null;
  };

  const rawDate = get('Dive Date,Time', 'Dive Date, Time', 'Date');
  const dm = rawDate ? /(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?/i.exec(rawDate) : null;
  if (!dm) throw new Error(tr('Na stronie DiveCloud nie ma daty nurkowania.'));
  // DiveCloud writes US dates (MM/DD/YYYY); a first number over 12 can only be a day.
  let [month, day] = [Number(dm[1]), Number(dm[2])];
  if (month > 12) [month, day] = [day, month];
  let hour = Number(dm[4]);
  if (dm[7]?.toUpperCase() === 'PM' && hour < 12) hour += 12;
  if (dm[7]?.toUpperCase() === 'AM' && hour === 12) hour = 0;
  const p = (n: number) => String(n).padStart(2, '0');
  const at = `${dm[3]}-${p(month)}-${p(day)}T${p(hour)}:${dm[5]}:${dm[6] ?? '00'}`;

  const dur = get('Elapsed Dive Time', 'Dive Time');
  const dParts = dur?.match(/\d+/g)?.map(Number) ?? [];
  const durationSec = dParts.length >= 3 ? dParts[0] * 3600 + dParts[1] * 60 + dParts[2] : dParts.length === 2 ? dParts[0] * 60 + dParts[1] : null;

  const depth = get('Max. Depth', 'Max Depth');
  const dv = depth ? Number(/[\d.]+/.exec(depth)?.[0]) : NaN;
  const maxDepth = Number.isFinite(dv) ? (/ft/i.test(depth!) ? dv * 0.3048 : dv) : null;

  const num = (v: string | null) => (v && Number.isFinite(Number(v)) && v.trim() !== '' ? Number(v) : null);
  const lat = num(get('Latitude'));
  const lon = num(get('Longitude'));
  const region = [get('City'), get('State/Province'), get('Country')].filter(Boolean).join(', ') || null;

  return {
    at,
    durationSec,
    maxDepth,
    siteName: get('Dive Site'),
    region,
    lat: lat !== null && lon !== null && (lat !== 0 || lon !== 0) ? lat : null,
    lon: lat !== null && lon !== null && (lat !== 0 || lon !== 0) ? lon : null,
    memo: get('Dive Memo'),
    pdcNumber: num(get('PDC Dive#')),
    model: get('PDC Model'),
    source,
  };
}

// Parsed once: matching compares every found dive with every logbook dive, again on each refresh.
const parsed = new Map<string, number>();
const wallMs = (w: string) => {
  let t = parsed.get(w);
  if (t === undefined) {
    t = Date.parse(w.slice(0, 19) + 'Z');
    if (parsed.size > 20000) parsed.clear();
    parsed.set(w, t);
  }
  return t;
};

/**
 * Finds our dive for a DiverLog+ dive. The clocks may differ by hours, so
 * time only narrows the search (±26 h); duration and depth decide.
 */
export function matchDiveCloud(d: DiveCloudDive, dives: DiveForClock[]): DiveCloudMatch | null {
  const t = wallMs(d.at);
  let best: { dive: DiveForClock; score: number } | null = null;
  for (const x of dives) {
    const off = Math.abs(wallMs(x.watch) - t);
    if (off > 26 * 3600000) continue;
    const durDiff = d.durationSec !== null && x.durationSec !== null ? Math.abs(d.durationSec - x.durationSec) / 60 : null;
    const depthDiff = d.maxDepth !== null && x.maxDepth !== null ? Math.abs(d.maxDepth - x.maxDepth) : null;
    if (durDiff === null && depthDiff === null) continue;
    if ((durDiff ?? 0) > 2.5 || (depthDiff ?? 0) > 0.6) continue;
    const score = (durDiff ?? 1) + (depthDiff ?? 0.3) * 4 + off / 3600000 / 24;
    if (!best || score < best.score) best = { dive: x, score };
  }
  if (!best) return null;
  return { dive: d, diveId: best.dive.id, watch: best.dive.watch, offsetMin: Math.round((t - wallMs(best.dive.watch)) / 60000) };
}

/** "+4 h", "−35 min", "+5 h 30 min". */
export function formatOffset(min: number): string {
  if (Math.abs(min) < 1) return '0 min';
  const sign = min > 0 ? '+' : '−';
  const a = Math.abs(min);
  const h = Math.floor(a / 60);
  const m = a % 60;
  return `${sign}${h ? `${h} h` : ''}${h && m ? ' ' : ''}${m ? `${m} min` : ''}`;
}
