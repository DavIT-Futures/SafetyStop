/**
 * Logbook as a printable A4 document (HTML for expo-print): a cover with the
 * totals and one entry per dive with its profile, site, GPS, notes and a box
 * for the buddy's signature or the dive centre's stamp.
 */
import { LOGO_SVG } from '@/components/brand/Logo';
import { countryName } from '@/data/catalog';
import type { DiveDetail, Site } from '@/db/database';
import { profilePoints } from '@/dive/analysis';
import { formatDate, formatHours, formatTime } from '@/dive/summary';
import { tr } from '@/i18n';
import { APP_VERSION } from '@/version';

export type PdfOptions = { diver: string; showGps: boolean; stamps: boolean; title: string };

/** Maps of the dive spots: SVG content per place (shared by dives at the same spot) and the place of each dive. */
export type PdfMaps = { defs: Map<string, string>; byDive: Map<number, string>; w: number; h: number };

/** Frame of the map in a PDF entry (SVG units), tiles twice as sharp for print. */
export const PDF_MAP = { w: 240, h: 120, scale: 2 };

const esc = (s: string | null | undefined) =>
  (s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function profileSvg(d: DiveDetail): string {
  const pts = profilePoints(d.raw);
  if (pts.length < 2) return '';
  const W = 260;
  const H = 86;
  const tMax = pts[pts.length - 1].t || 1;
  const dMax = Math.max(6, ...pts.map((p) => p.depth)) * 1.1;
  const step = Math.max(1, Math.floor(pts.length / 160));
  let line = '';
  for (let i = 0; i < pts.length; i += step) {
    const p = pts[i];
    line += `${line ? 'L' : 'M'}${((p.t / tMax) * W).toFixed(1)} ${((p.depth / dMax) * H).toFixed(1)}`;
  }
  const y5 = ((5 / dMax) * H).toFixed(1);
  return `<svg class="profile" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
    <path d="${line}L${W} 0L0 0Z" fill="#D7F2EF"/>
    <line x1="0" x2="${W}" y1="${y5}" y2="${y5}" stroke="#E8A200" stroke-width="1" stroke-dasharray="4 3"/>
    <path d="${line}" fill="none" stroke="#0B8F84" stroke-width="1.6"/>
  </svg>`;
}

function entry(d: DiveDetail, site: Site | undefined, o: PdfOptions, maps: PdfMaps | undefined, mapIds: Map<string, string>): string {
  const gas = d.raw.gasmixes[0];
  const place = [site?.region, site?.country ? countryName(site.country) : null].filter(Boolean).join(', ');
  const lat = d.lat ?? d.siteLat;
  const lon = d.lon ?? d.siteLon;
  const cells: [string, string][] = [
    [tr('Maks. głęb.'), d.maxDepth !== null ? `${d.maxDepth.toFixed(1)} m` : '–'],
    [tr('Śr. głęb.'), d.avgDepth !== null ? `${d.avgDepth.toFixed(1)} m` : '–'],
    [tr('Czas'), d.durationSec ? `${Math.round(d.durationSec / 60)} min` : '–'],
    [tr('Woda'), d.tempMin !== null ? `${d.tempMin.toFixed(0)} °C` : '–'],
    [tr('Gaz'), gas ? (gas.o2 > 21.5 ? `EAN${Math.round(gas.o2)}` : tr('powietrze')) : '–'],
    [tr('Komputer'), d.deviceModel ?? '–'],
  ];
  if (o.showGps && lat !== null && lon !== null) cells.push(['GPS', `${lat.toFixed(4)}, ${lon.toFixed(4)}`]);
  if (d.buddy) cells.push([tr('Partner (buddy)'), d.buddy]);
  const mapKey = maps?.byDive.get(d.id);
  const mapId = mapKey ? mapIds.get(mapKey) : undefined;
  const map = mapId && maps ? `<svg class="map" viewBox="0 0 ${maps.w} ${maps.h}"><use href="#${mapId}"/></svg>` : '';
  return `<section class="dive">
    <div class="head">
      <div class="num">#${d.number}</div>
      <div class="title">
        <div class="site">${esc(d.siteName ?? tr('Bez miejsca'))}</div>
        <div class="meta">${esc([formatDate(d.datetime), formatTime(d.datetime), place].filter(Boolean).join(' · '))}</div>
      </div>
    </div>
    <div class="body">
      <div class="left">
        <table>${cells.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>
        ${d.notes ? `<p class="notes">${esc(d.notes)}</p>` : ''}
      </div>
      <div class="right">
        ${profileSvg(d)}
        ${map}
        ${o.stamps ? `<div class="stamp">${esc(tr('Podpis partnera / pieczątka centrum'))}</div>` : ''}
      </div>
    </div>
  </section>`;
}

export function logbookHtml(dives: DiveDetail[], sites: Site[], o: PdfOptions, maps?: PdfMaps): string {
  const mapIds = new Map([...(maps?.defs.keys() ?? [])].map((k, i) => [k, `m${i}`]));
  const defs = maps && maps.defs.size ? `<svg class="defs" width="0" height="0"><defs>${[...maps.defs].map(([k, v]) => `<g id="${mapIds.get(k)}">${v}</g>`).join('')}</defs></svg>` : '';
  const byId = new Map(sites.map((s) => [s.id, s]));
  const sorted = [...dives].sort((a, b) => (a.datetime ?? '').localeCompare(b.datetime ?? ''));
  const totalSec = sorted.reduce((n, d) => n + (d.durationSec ?? 0), 0);
  const depths = sorted.map((d) => d.maxDepth).filter((x): x is number => x !== null);
  const countries = [...new Set(sorted.map((d) => byId.get(d.siteId ?? -1)?.country).filter((c): c is string => !!c).map((c) => countryName(c) ?? c))];
  const first = sorted[0]?.datetime ?? null;
  const last = sorted[sorted.length - 1]?.datetime ?? null;
  const tiles: [string, string][] = [
    [String(sorted.length), tr('nurkowań')],
    [formatHours(totalSec), tr('pod wodą')],
    [depths.length ? `${Math.max(...depths).toFixed(1)} m` : '–', tr('maks. głębokość')],
    [String(countries.length), tr('kraje')],
  ];

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
  @page { size: A4; margin: 14mm 12mm 16mm; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, Roboto, "Segoe UI", Arial, sans-serif; color: #0F2430; font-size: 10.5pt; margin: 0; }
  .cover { height: 250mm; display: flex; flex-direction: column; justify-content: center; page-break-after: always; }
  .cover .logo { width: 34mm; height: 34mm; }
  .cover h1 { font-size: 30pt; margin: 8mm 0 2mm; }
  .cover .who { font-size: 16pt; color: #0B8F84; font-weight: 700; }
  .cover .range { color: #51697A; margin-top: 2mm; font-size: 12pt; }
  .tiles { display: flex; gap: 4mm; margin: 12mm 0 8mm; }
  .tile { flex: 1; min-width: 0; border: 1px solid #D5E0E8; border-radius: 3mm; padding: 3.5mm; }
  .tile b { display: block; font-size: 16pt; white-space: nowrap; }
  .tile span { color: #51697A; font-size: 9pt; text-transform: uppercase; letter-spacing: .5px; }
  .countries { color: #51697A; font-size: 11pt; }
  .brand { margin-top: auto; color: #51697A; font-size: 9pt; }
  .brand b { color: #0B8F84; }
  .dive { border: 1px solid #D5E0E8; border-radius: 3mm; padding: 4mm; margin-bottom: 5mm; page-break-inside: avoid; }
  .head { display: flex; gap: 4mm; align-items: center; border-bottom: 1px solid #E6EEF3; padding-bottom: 2.5mm; margin-bottom: 3mm; }
  .num { background: #0B8F84; color: #fff; font-weight: 800; border-radius: 2mm; padding: 1.5mm 3mm; font-size: 12pt; }
  .site { font-weight: 800; font-size: 13pt; }
  .meta { color: #51697A; font-size: 9.5pt; margin-top: .5mm; }
  .body { display: flex; gap: 5mm; }
  .left { flex: 1.1; }
  .right { flex: 1; display: flex; flex-direction: column; gap: 3mm; }
  table { border-collapse: collapse; width: 100%; }
  th { text-align: left; color: #51697A; font-weight: 600; padding: .8mm 2mm .8mm 0; width: 34%; font-size: 9pt; }
  td { padding: .8mm 0; font-weight: 600; }
  .notes { margin: 2.5mm 0 0; font-size: 9.5pt; color: #2B4251; white-space: pre-wrap; }
  .profile { width: 100%; height: 26mm; border: 1px solid #E6EEF3; border-radius: 2mm; }
  .map { width: 100%; aspect-ratio: 2 / 1; display: block; border-radius: 2mm; overflow: hidden; }
  .defs { position: absolute; width: 0; height: 0; overflow: hidden; }
  .stamp { flex: 1; min-height: 20mm; border: 1px dashed #A9BAC6; border-radius: 2mm; color: #8FA3B1; font-size: 8pt; padding: 1.5mm 2mm; }
  .foot { text-align: center; color: #8FA3B1; font-size: 8pt; margin-top: 4mm; }
  </style></head><body>
  ${defs}
  <div class="cover">
    <div class="logo">${LOGO_SVG}</div>
    <h1>${esc(o.title)}</h1>
    ${o.diver ? `<div class="who">${esc(o.diver)}</div>` : ''}
    <div class="range">${esc(first ? `${formatDate(first)} – ${formatDate(last)}` : '')}</div>
    <div class="tiles">${tiles.map(([v, l]) => `<div class="tile"><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join('')}</div>
    ${countries.length ? `<div class="countries">${esc(countries.join(' · '))}</div>` : ''}
    <div class="brand">SafetyStop v${esc(APP_VERSION)} · by <b>DavIT Futures</b> · davit.com.pl · ${esc(tr('wygenerowano {date}', { date: formatDate(new Date().toISOString()) }))}</div>
  </div>
  ${sorted.map((d) => entry(d, byId.get(d.siteId ?? -1), o, maps, mapIds)).join('\n')}
  <div class="foot">SafetyStop · by DavIT Futures · davit.com.pl</div>
  </body></html>`;
}
