/**
 * DiverLog+ dive files (.zxu, DAN DL7 with an <AQUALUNG> block), as stored in
 * DiveCloud. The XML-ish header holds what the dive computer does not know:
 *   <DIVE_DT>20231012183100</DIVE_DT>
 *   <LOCATION>GPS=[29.527761,34.97842],LOCNAME=[Cyprus caves],CITY=[Aqaba],
 *             STATE/PROVINCE=[Aqaba Governorate],COUNTRY=[Jordan],MINTEMP=…</LOCATION>
 *   <DIVESTATS>DIVENO=1,…,EDT=004300,SI=002100,MAXDEPTH=27.127…,MINTEMP=26.1</DIVESTATS>
 *   <DIVEMEMO>…</DIVEMEMO>, <PDC_SERIAL>, <PDC_MODEL>, <DUID>
 */
import type { DiveCloudDive } from './divecloud';

export type ZxuDive = DiveCloudDive & { serial: string | null; duid: string | null };

const tag = (s: string, name: string) => {
  const m = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, 'i').exec(s);
  return m ? m[1].trim() : null;
};
/** KEY=[value] or KEY=value inside a comma list. */
const field = (s: string | null, key: string) => {
  if (!s) return null;
  const re = new RegExp(`(?:^|,)${key.replace(/[/]/g, '\\/')}=(?:\\[([^\\]]*)\\]|([^,]*))`, 'i');
  const m = re.exec(s);
  const v = (m?.[1] ?? m?.[2])?.trim();
  return v ? v : null;
};

export function isZxu(text: string): boolean {
  return /^FSH\|/.test(text.trimStart()) && /<AQUALUNG>|ZDH\|/i.test(text.slice(0, 20000));
}

export function parseZxu(text: string, source: string): ZxuDive {
  const dt = tag(text, 'DIVE_DT') ?? /^ZDH\|[^|]*\|[^|]*\|[^|]*\|[^|]*\|(\d{14})/m.exec(text)?.[1] ?? null;
  if (!dt || !/^\d{12,14}$/.test(dt)) throw new Error('Plik ZXU bez daty nurkowania.');
  const at = `${dt.slice(0, 4)}-${dt.slice(4, 6)}-${dt.slice(6, 8)}T${dt.slice(8, 10)}:${dt.slice(10, 12)}:${dt.slice(12, 14) || '00'}`;

  const loc = tag(text, 'LOCATION');
  const gps = field(loc, 'GPS')?.split(',').map((x) => Number(x.trim()));
  const lat = gps && gps.length === 2 && Number.isFinite(gps[0]) && Number.isFinite(gps[1]) && (gps[0] !== 0 || gps[1] !== 0) ? gps[0] : null;
  const lon = lat !== null ? gps![1] : null;

  const stats = tag(text, 'DIVESTATS');
  const edt = field(stats, 'EDT');
  let durationSec = edt && /^\d{6}$/.test(edt) ? Number(edt.slice(0, 2)) * 3600 + Number(edt.slice(2, 4)) * 60 + Number(edt.slice(4, 6)) : null;
  if (durationSec === null) {
    // Fall back to start/end in ZDH/ZDT.
    const end = /^ZDT\|[^|]*\|[^|]*\|[^|]*\|(\d{14})/m.exec(text)?.[1];
    if (end) durationSec = Math.round((Date.parse(`${end.slice(0, 4)}-${end.slice(4, 6)}-${end.slice(6, 8)}T${end.slice(8, 10)}:${end.slice(10, 12)}:${end.slice(12, 14)}Z`) - Date.parse(at + 'Z')) / 1000);
  }
  const depth = Number(field(stats, 'MAXDEPTH') ?? /^ZDT\|[^|]*\|[^|]*\|([\d.]+)/m.exec(text)?.[1]);

  const region = [field(loc, 'CITY'), field(loc, 'STATE/PROVINCE'), field(loc, 'COUNTRY')].filter(Boolean);
  // A city that repeats the country ("Cyprus, Larnaka, Cyprus") says nothing new.
  const uniqueRegion = region.filter((r, i) => region.indexOf(r) === i).join(', ') || null;

  return {
    at,
    durationSec,
    maxDepth: Number.isFinite(depth) && depth > 0 ? depth : null,
    siteName: field(loc, 'LOCNAME') ?? (tag(text, 'TITLE') || null),
    region: uniqueRegion,
    lat,
    lon,
    memo: tag(text, 'DIVEMEMO'),
    pdcNumber: Number(field(stats, 'DIVENO')) || null,
    model: tag(text, 'PDC_MODEL'),
    source,
    serial: tag(text, 'PDC_SERIAL'),
    duid: tag(text, 'DUID'),
  };
}
