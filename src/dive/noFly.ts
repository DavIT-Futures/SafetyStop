import { tr } from '@/i18n';
/**
 * Flying-after-diving reminder based on DAN's suggested minimum surface
 * intervals (no symptoms, cabin altitude 2,000–8,000 ft):
 *   12 h  single no-deco dive
 *   18 h  repetitive or multi-day no-deco dives
 *   24 h  dives with mandatory decompression
 * The dive computer's own no-fly time takes precedence.
 */

export type NoFlyDive = { datetime: string | null; durationSec: number | null; hadDeco: boolean };

export type NoFly = {
  /** When flying is OK according to the rule (ms since epoch). */
  until: number;
  hours: 12 | 18 | 24;
  reason: string;
  lastDiveEnd: number;
};

const H = 3600 * 1000;

function endOf(d: NoFlyDive): number | null {
  if (!d.datetime) return null;
  const start = Date.parse(d.datetime); // computer local time, parsed as phone local time
  return Number.isFinite(start) ? start + (d.durationSec ?? 0) * 1000 : null;
}

/** Null when the last dive is long enough ago. */
export function computeNoFly(dives: NoFlyDive[], now = Date.now()): NoFly | null {
  const recent = dives
    .map((d) => ({ d, end: endOf(d) }))
    .filter((x): x is { d: NoFlyDive; end: number } => x.end !== null && x.end <= now + H && now - x.end < 48 * H)
    .sort((a, b) => b.end - a.end);
  if (!recent.length) return null;

  const last = recent[0].end;
  const window = recent.filter((x) => last - x.end < 24 * H);
  const days = new Set(recent.map((x) => x.d.datetime!.slice(0, 10)));

  let hours: 12 | 18 | 24 = 12;
  let reason = tr('jedno nurkowanie bez dekompresji');
  if (recent.some((x) => x.d.hadDeco && last - x.end < 24 * H)) {
    hours = 24;
    reason = tr('nurkowanie z obowiązkową dekompresją');
  } else if (window.length > 1 || days.size > 1) {
    hours = 18;
    reason = window.length > 1 ? tr('kilka nurkowań') : tr('nurkowanie kilka dni z rzędu');
  }

  const until = last + hours * H;
  return until > now ? { until, hours, reason, lastDiveEnd: last } : null;
}

export function formatCountdown(ms: number): string {
  const min = Math.max(0, Math.round(ms / 60000));
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h > 0 ? tr('{h} h {m} min', { h, m }) : `${m} min`;
}
