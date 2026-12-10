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
   * Empty logbook: the computer with the most files in DiveCloud is taken as the
   * user's own (its dives, in `other`, are full dives with profiles), so nothing
   * has to be downloaded from the watch first.
   */
  ownSerial: string | null;
};

const serialOf = (d: DiveCloudDive) => ((d as ZxuDive).serial ? String((d as ZxuDive).serial) : null);

export function planDiveCloud(found: DiveCloudDive[], clock: ClockDive[], devices: Device[]): DiveCloudPlan {
  const plan: DiveCloudPlan = { matches: [], addOwn: [], other: new Map(), learnSerial: [], inTrash: 0, ownSerial: null };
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
      const own = serial === null || (tryMain.length >= Math.min(2, dives.length) && tryMain.length >= dives.length * 0.5);
      if (own && mainId !== null) {
        deviceId = mainId;
        candidates = mainDives;
        matches = tryMain;
        if (serial && !devices.find((d) => d.id === mainId)?.serial) plan.learnSerial.push({ deviceId: mainId, serial });
      }
    }

    if (deviceId === null) {
      if (serial) plan.other.set(serial, dives.filter((d): d is ZxuDive => 'serial' in d));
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
    for (const d of dives) if (!used.has(d) && 'serial' in d) plan.addOwn.push({ dive: d as ZxuDive, deviceId });
  }
  if (mainId === null && !clock.length) {
    plan.ownSerial = [...plan.other.entries()].sort((a, b) => b[1].length - a[1].length)[0]?.[0] ?? null;
  }
  return plan;
}
