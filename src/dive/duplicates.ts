import type { ProfileDive } from '@/db/database';

/**
 * Finds dives that are probably the same dive recorded twice: by another
 * computer (a buddy's, or the same dive imported from DiverLog+) or with a
 * broken clock. The profile decides; the date only helps, because a wrong
 * clock can move a duplicate by hours or days.
 */
export type DuplicatePair = {
  a: ProfileDive;
  b: ProfileDive;
  /** 0–100. */
  score: number;
  /** Root mean square depth difference along the dive, metres. */
  rmse: number;
  minutesApart: number | null;
};

const wallMs = (w: string) => Date.parse(w.slice(0, 19) + 'Z');

/** Depth at time t by linear interpolation. */
function depthAt(profile: [number, number][], t: number): number {
  if (!profile.length) return 0;
  if (t <= profile[0][0]) return profile[0][1];
  for (let i = 1; i < profile.length; i++) {
    if (profile[i][0] >= t) {
      const [t0, d0] = profile[i - 1];
      const [t1, d1] = profile[i];
      return t1 === t0 ? d1 : d0 + ((d1 - d0) * (t - t0)) / (t1 - t0);
    }
  }
  return profile[profile.length - 1][1];
}

/** RMSE of the two profiles over their common duration; the best of small start shifts (±2 min). */
export function profileRmse(a: [number, number][], b: [number, number][]): number {
  if (a.length < 3 || b.length < 3) return Infinity;
  const end = Math.min(a[a.length - 1][0], b[b.length - 1][0]);
  if (end < 120) return Infinity;
  let best = Infinity;
  for (let shift = -120; shift <= 120; shift += 20) {
    let sum = 0;
    let n = 0;
    for (let t = 0; t <= end; t += 20) {
      const tb = t + shift;
      if (tb < 0 || tb > end) continue;
      const d = depthAt(a, t) - depthAt(b, tb);
      sum += d * d;
      n++;
    }
    if (n > 5) best = Math.min(best, Math.sqrt(sum / n));
  }
  return best;
}

type DiveMeta = Pick<ProfileDive, 'durationSec' | 'maxDepth' | 'tempMin'>;

/** Cheap check without the profile: duration, depth and water temperature close enough to compare profiles. */
export function metaMatch(a: DiveMeta, b: DiveMeta): boolean {
  if (a.durationSec === null || b.durationSec === null || a.maxDepth === null || b.maxDepth === null) return false;
  const durDiff = Math.abs(a.durationSec - b.durationSec) / 60;
  const depthDiff = Math.abs(a.maxDepth - b.maxDepth);
  if (durDiff > Math.max(4, (Math.max(a.durationSec, b.durationSec) / 60) * 0.12)) return false;
  if (depthDiff > Math.max(2, Math.max(a.maxDepth, b.maxDepth) * 0.1)) return false;
  return !(a.tempMin !== null && b.tempMin !== null && Math.abs(a.tempMin - b.tempMin) > 3);
}

/** Dives that have at least one possible twin by duration, depth and temperature: only these need a profile. */
export function candidateIds(dives: ProfileDive[], dismissed?: Set<string>): Set<number> {
  const ids = new Set<number>();
  const sorted = [...dives].sort((x, y) => (x.durationSec ?? 0) - (y.durationSec ?? 0));
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const a = sorted[i];
      const b = sorted[j];
      if ((b.durationSec ?? 0) - (a.durationSec ?? 0) > 10 * 60) break;
      if (dismissed?.has(`${Math.min(a.id, b.id)}-${Math.max(a.id, b.id)}`)) continue;
      if (metaMatch(a, b)) {
        ids.add(a.id);
        ids.add(b.id);
      }
    }
  }
  return ids;
}

export function compareDives(a: ProfileDive, b: ProfileDive): DuplicatePair | null {
  if (!metaMatch(a, b) || a.durationSec === null || b.durationSec === null || a.maxDepth === null || b.maxDepth === null) return null;
  const durDiff = Math.abs(a.durationSec - b.durationSec) / 60;
  const depthDiff = Math.abs(a.maxDepth - b.maxDepth);
  const tempDiff = a.tempMin !== null && b.tempMin !== null ? Math.abs(a.tempMin - b.tempMin) : null;

  const rmse = profileRmse(a.profile, b.profile);
  if (!Number.isFinite(rmse) || rmse > 3) return null;
  const minutesApart = a.datetime && b.datetime ? Math.abs(wallMs(a.datetime) - wallMs(b.datetime)) / 60000 : null;
  // One computer cannot record two dives at once: on the same computer a pair is a
  // duplicate only at (almost) the same time or a whole-hour clock shift with a near-identical profile.
  if (a.deviceId !== null && a.deviceId === b.deviceId && minutesApart !== null && minutesApart > 15) {
    const offHour = Math.min(minutesApart % 60, 60 - (minutesApart % 60));
    if (offHour > 2 || rmse > 0.5) return null;
  }

  let score = 100 - rmse * 18 - durDiff * 3 - depthDiff * 6 - (tempDiff ?? 1) * 4;
  // Same time (allowing a time-zone error) makes it more likely; far apart barely matters for a broken clock.
  if (minutesApart !== null) {
    if (minutesApart <= 15) score += 10;
    else if (minutesApart <= 14 * 60 && minutesApart % 60 <= 15) score += 5;
    else if (minutesApart > 60 * 24 * 365) score -= 10;
  }
  score = Math.max(0, Math.min(100, Math.round(score)));
  return score >= 60 ? { a, b, score, rmse, minutesApart: minutesApart === null ? null : Math.round(minutesApart) } : null;
}

/** All likely duplicate pairs, best first; pairs the user marked as different are skipped. */
export function findDuplicates(dives: ProfileDive[], dismissed: Set<string>): DuplicatePair[] {
  const out: DuplicatePair[] = [];
  const sorted = [...dives].sort((x, y) => (x.durationSec ?? 0) - (y.durationSec ?? 0));
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const a = sorted[i];
      const b = sorted[j];
      if ((b.durationSec ?? 0) - (a.durationSec ?? 0) > 10 * 60) break;
      const key = `${Math.min(a.id, b.id)}-${Math.max(a.id, b.id)}`;
      if (dismissed.has(key)) continue;
      const p = compareDives(a, b);
      if (p) out.push(p);
    }
  }
  // Each dive in at most one pair: the best one.
  out.sort((x, y) => y.score - x.score);
  const used = new Set<number>();
  return out.filter((p) => {
    if (used.has(p.a.id) || used.has(p.b.id)) return false;
    used.add(p.a.id);
    used.add(p.b.id);
    return true;
  });
}

/** Number of likely duplicate pairs now (for badges). */
export async function countDuplicates(): Promise<number> {
  const { listDismissedPairs, listProfiles } = await import('@/db/database');
  const dismissed = await listDismissedPairs();
  const dives = await listProfiles((ds) => candidateIds(ds, dismissed));
  return findDuplicates(dives, dismissed).length;
}

/** Logbook dives that look like the same dive as this one (e.g. before restoring it from the trash), best first. */
export function duplicatesOf(dive: ProfileDive, others: ProfileDive[]): DuplicatePair[] {
  return others
    .filter((o) => o.id !== dive.id)
    .map((o) => compareDives(dive, o))
    .filter((p): p is DuplicatePair => p !== null)
    .sort((x, y) => y.score - x.score);
}
