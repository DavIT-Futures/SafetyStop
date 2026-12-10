import type { RawDive } from '@modules/dive-computer';

import { lang, plural, tr } from '@/i18n';

export function formatDuration(sec?: number): string {
  if (sec === undefined) return '–';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatDateTime(iso?: string): string {
  if (!iso) return tr('Brak daty');
  const [date, time] = iso.split('T');
  const [y, mo, d] = date.split('-');
  return `${d}.${mo}.${y} ${time?.slice(0, 5) ?? ''}`;
}

/** Number of ascent-rate warnings the computer logged during the dive. */
export function ascentWarnings(dive: RawDive): number {
  return dive.events.filter((e) => e.type === 'ascent').length;
}

export function minTemperature(dive: RawDive): number | undefined {
  if (dive.tempMin !== undefined) return dive.tempMin;
  const temps = dive.samples.map((s) => s.temp).filter((t): t is number => t !== undefined);
  return temps.length ? Math.min(...temps) : undefined;
}

export const MONTHS =
  lang === 'en'
    ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    : ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];

/** "3 sty 2024" */
export function formatDate(iso?: string | null): string {
  if (!iso) return tr('Brak daty');
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return `${d} ${MONTHS[m - 1] ?? m} ${y}`;
}

/** "04:01" */
export function formatTime(iso?: string | null): string {
  return iso ? iso.slice(11, 16) : '';
}

/** "12 h 40 min" */
export function formatHours(totalSec: number): string {
  const h = Math.floor(totalSec / 3600);
  const m = Math.round((totalSec % 3600) / 60);
  return h > 0 ? tr('{h} h {m} min', { h, m }) : `${m} min`;
}

export function formatMinutes(sec?: number | null): string {
  return sec === undefined || sec === null ? '–' : String(Math.round(sec / 60));
}

export function formatDepth(m?: number | null): string {
  return m === undefined || m === null ? '–' : m.toFixed(1);
}

/** "1 h 25 min" from minutes. */
export function formatInterval(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h >= 48) {
    const d = Math.round(h / 24);
    return `${d} ${plural(d, 'dzień', 'dni', 'dni')}`;
  }
  // Long intervals in whole hours: "29 h 56 min" doesn't fit a stat tile.
  if (h >= 10) return `${Math.round(min / 60)} h`;
  return h > 0 ? tr('{h} h {m} min', { h, m }) : `${m} min`;
}

/** Local "3 sty 2024, 18:05" for a UTC ISO timestamp (sync times, not dive times). */
export function formatTimestamp(isoUtc?: string | null): string {
  if (!isoUtc) return '';
  const d = new Date(isoUtc);
  if (Number.isNaN(d.getTime())) return '';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${hh}:${mm}`;
}
