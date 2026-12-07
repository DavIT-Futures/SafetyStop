import type { RawDive } from '@modules/dive-computer';

export function formatDuration(sec?: number): string {
  if (sec === undefined) return '–';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatDateTime(iso?: string): string {
  if (!iso) return 'Brak daty';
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
