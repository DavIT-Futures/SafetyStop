import type { ClockDive, Device } from '@/db/database';

import { DiveCloudDive, DiveCloudMatch, matchDiveCloud } from './divecloud';
import type { ZxuDive } from './zxu';

/**
 * What a DiveCloud import will do. Files of a computer already in the logbook
 * (same serial, or most of its dives match that computer's dives) update those
 * dives; the ones missing are added. Files of any other computer (e.g. a
 * buddy's watch on the same account) become dives of that computer, shown in
 * the logbook only with the "other watches" switch on.
 */
export type DiveCloudPlan = {
  matches: DiveCloudMatch[];
  /** Own computer's dives not in the logbook yet. */
  addOwn: { dive: ZxuDive; deviceId: number }[];
  /** Dives of other computers, by serial. */
  other: Map<string, ZxuDive[]>;
  /** Serials recognised as the user's own computer that the logbook did not know yet. */
  learnSerial: { deviceId: number; serial: string }[];
  /** Files matching dives the user put in the trash: skipped. */
  inTrash: number;
  /**
   * Empty logbook: the computer with the most files in DiveCloud becomes the
   * main one, and every computer on the account counts as the user's own (an
   * account usually holds one diver's watches, e.g. an old and a new one), so
   * the whole history shows without downloading from the watch first.
   */
  ownSerial: string | null;
  /** Empty logbook: all computers of the account are the user's. */
  allOwn: boolean;
};

/** A dive file (with a profile), not a share page or a map point. */
export const isFile = (d: DiveCloudDive): d is ZxuDive => 'duid' in d;
/** Files whose computer is unknown (no serial in the file or its name) are grouped under ''. */
const serialOf = (d: DiveCloudDive) => ((d as ZxuDive).serial ? String((d as ZxuDive).serial) : isFile(d) ? '' : null);

export function planDiveCloud(found: DiveCloudDive[], clock: ClockDive[], devices: Device[]): DiveCloudPlan {
  const plan: DiveCloudPlan = { matches: [], addOwn: [], other: new Map(), learnSerial: [], inTrash: 0, ownSerial: null, allOwn: false };
  const counts = new Map<number, number>();
  for (const c of clock) if (c.deviceId !== null) counts.set(c.deviceId, (counts.get(c.deviceId) ?? 0) + 1);
  const mainId = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  const bySerial = new Map<string | null, DiveCloudDive[]>();
  for (const d of found) {
    const s = serialOf(d);
    const list = bySerial.get(s);
    if (list) list.push(d);
    else bySerial.set(s, [d]);
  }

  for (const [serial, dives] of bySerial) {
    const known = serial ? devices.find((d) => d.serial !== null && String(d.serial) === serial) : undefined;
    let deviceId: number | null = known?.id ?? null;
    let candidates = deviceId !== null ? clock.filter((c) => c.deviceId === deviceId) : [];
    let matches = deviceId !== null ? dives.map((d) => matchDiveCloud(d, candidates)).filter((m): m is DiveCloudMatch => !!m) : [];

    if (deviceId === null) {
      // Unknown serial (or a share page without one): is it the main computer?
      const mainDives = clock.filter((c) => c.deviceId === mainId);
      const tryMain = dives.map((d) => matchDiveCloud(d, mainDives)).filter((m): m is DiveCloudMatch => !!m);
      const own = serial === null || serial === '' || (tryMain.length >= Math.min(2, dives.length) && tryMain.length >= dives.length * 0.5);
      if (own && mainId !== null) {
        deviceId = mainId;
        candidates = mainDives;
        matches = tryMain;
        if (serial && serial !== '' && !devices.find((d) => d.id === mainId)?.serial) plan.learnSerial.push({ deviceId: mainId, serial });
      }
    }

    if (deviceId === null) {
      if (serial !== null) plan.other.set(serial, dives.filter(isFile));
      continue;
    }
    // One logbook dive takes at most one file: the closest.
    const best = new Map<number, DiveCloudMatch>();
    for (const m of matches) {
      const prev = best.get(m.diveId);
      if (!prev || Math.abs(m.offsetMin) < Math.abs(prev.offsetMin)) best.set(m.diveId, m);
    }
    const used = new Set([...best.values()].map((m) => m.dive));
    // A dive in the trash is recognised (so it is not added again as new) but left alone.
    const trashed = new Set(candidates.filter((c) => c.trashed).map((c) => c.id));
    for (const m of best.values()) {
      if (trashed.has(m.diveId)) plan.inTrash++;
      else plan.matches.push(m);
    }
    for (const d of dives) if (!used.has(d) && isFile(d)) plan.addOwn.push({ dive: d as ZxuDive, deviceId });
  }
  if (mainId === null && !clock.length) {
    plan.ownSerial = [...plan.other.entries()].sort((a, b) => b[1].length - a[1].length)[0]?.[0] ?? null;
    plan.allOwn = plan.ownSerial !== null;
  }
  return plan;
}

/** The same dive seen twice (map point, share page, file) has the same key. */
export const diveKey = (d: DiveCloudDive) => `${d.at}|${d.durationSec ?? ''}|${d.maxDepth?.toFixed(1) ?? ''}`;

/**
 * Adds found dives to the list. A dive file (with its profile) always wins over
 * a map point or a share page of the same dive, keeping their GPS and site if
 * it has none: otherwise map points seen first would hide the files to save.
 */
export function mergeFound(found: Map<string, DiveCloudDive>, dives: DiveCloudDive[]): void {
  for (const d of dives) {
    const k = diveKey(d);
    const prev = found.get(k);
    if (!prev) found.set(k, d);
    else if (isFile(d) && !isFile(prev)) found.set(k, d.lat === null && prev.lat !== null ? { ...d, lat: prev.lat, lon: prev.lon, siteName: d.siteName ?? prev.siteName } : d);
    else if (!isFile(prev) && !isFile(d) && d.lat !== null && prev.lat === null) found.set(k, d);
  }
}
