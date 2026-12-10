import {
  addPosition,
  applyClockOffset,
  assignSiteByName,
  backupNow,
  ClockDive,
  fillNotesIfEmpty,
  importedDevice,
  inTransaction,
  insertImportedDive,
  listClockDives,
  listDiveTimes,
  listPositions,
  listSites,
  localNow,
  saveSite,
  setShowOtherComputers,
  setDiveGps,
  setPhoneTime,
  updateDevice,
  upsertDevice,
} from '@/db/database';
import { batchChanges } from '@/db/store';
import { diag } from '@/diagnostics';
import { checkImportedPlace } from '@/dive/place';
import { getPosition } from '@/location';

import type { DiveCloudMatch } from './divecloud';
import type { DiveCloudPlan } from './divecloudPlan';
import { Fix, matchFixes, MatchResult } from './gpsImport';
import { proposeSitePositions } from './siteLookup';
import { ZxuDive, zxuToRawDive } from './zxu';

import { tr } from '@/i18n';

/** Writes matched positions (and site names) into the logbook. Returns how many dives changed. */
export async function applyMatches(matches: MatchResult[], source: string, overwrite: boolean): Promise<{ gps: number; sites: number }> {
  await backupNow(`before-import-${source}`);
  const dives = new Map((await listDiveTimes()).map((d) => [d.id, d]));
  let gps = 0;
  const bySite = new Map<string, { fix: Fix; ids: number[] }>();
  for (const m of matches) {
    const d = dives.get(m.diveId);
    if (!d) continue;
    if (m.fix.lat !== null && m.fix.lon !== null && (overwrite || d.lat === null)) {
      await setDiveGps([d.id], m.fix.lat, m.fix.lon, source, overwrite);
      gps++;
    }
    if (m.fix.siteName && d.siteId === null) {
      const key = m.fix.siteName.trim().toLowerCase();
      const entry = bySite.get(key) ?? { fix: m.fix, ids: [] };
      entry.ids.push(d.id);
      bySite.set(key, entry);
    }
  }
  let sites = 0;
  for (const { fix, ids } of bySite.values()) {
    await assignSiteByName(ids, { name: fix.siteName!.trim(), lat: fix.lat, lon: fix.lon, region: fix.region ?? null });
    sites += ids.length;
  }
  diag('IMPORT', `Applied ${matches.length} matches from ${source}: GPS ${gps}, sites ${sites}`);
  return { gps, sites };
}

/** Gives dives without GPS the position saved on the boat closest in time (within 3 h). */
export async function applySavedPositions(): Promise<number> {
  const positions = await listPositions();
  if (!positions.length) return 0;
  const dives = (await listDiveTimes()).filter((d) => d.lat === null);
  const fixes: Fix[] = positions.map((p) => ({ at: p.at, lat: p.lat, lon: p.lon }));
  const matches = matchFixes(dives, fixes, 180);
  for (const m of matches) await setDiveGps([m.diveId], m.fix.lat!, m.fix.lon!, 'boat');
  if (matches.length) diag('GPS', `Saved positions matched ${matches.length} dives`);
  return matches.length;
}

/** Saves the phone's position now (on the boat) and applies it to dives around this time. Null if no GPS. */
export async function saveBoatPosition(): Promise<{ matched: number } | null> {
  const pos = await getPosition({ fresh: true });
  if (!pos) return null;
  await addPosition({ at: localNow(), lat: pos.lat, lon: pos.lon, accuracy: pos.accuracy });
  diag('GPS', `Boat position saved ${pos.lat.toFixed(5)},${pos.lon.toFixed(5)} ±${Math.round(pos.accuracy ?? 0)} m`);
  return { matched: await applySavedPositions() };
}

/** Dives on the same trip as the anchor dive (same computer, gaps of at most 3 days, by the computer's clock). */
export function tripDiveIds(dives: ClockDive[], anchorId: number): number[] {
  const anchor = dives.find((d) => d.id === anchorId);
  if (!anchor) return [];
  const same = dives.filter((d) => d.deviceId === anchor.deviceId).sort((a, b) => a.watch.localeCompare(b.watch));
  const i = same.findIndex((d) => d.id === anchorId);
  const day = (w: string) => Date.parse(w.slice(0, 10) + 'T00:00:00Z');
  let lo = i;
  let hi = i;
  while (lo > 0 && day(same[lo].watch) - day(same[lo - 1].watch) <= 3 * 86400000) lo--;
  while (hi < same.length - 1 && day(same[hi + 1].watch) - day(same[hi].watch) <= 3 * 86400000) hi++;
  return same.slice(lo, hi + 1).map((d) => d.id);
}

const CHUNK = 40;

/** Runs fn for every item, CHUNK items per SQLite transaction (one disk sync per chunk). */
async function inChunks<T>(items: T[], fn: (item: T) => Promise<void>): Promise<void> {
  for (let i = 0; i < items.length; i += CHUNK) {
    const part = items.slice(i, i + CHUNK);
    await inTransaction(async () => {
      for (const item of part) await fn(item);
    });
  }
}

/** Saves DiverLog+ dives: phone time, GPS, site, memo. Manual data is never overwritten unless asked. */
export type ImportProgress = (done: number, total: number, phase: string) => void;

export async function applyDiveCloud(
  matches: DiveCloudMatch[],
  overwriteGps: boolean,
  onProgress?: ImportProgress,
  total = matches.length,
  skipBackup = false,
): Promise<{ times: number; gps: number; sites: number }> {
  if (!skipBackup) {
    onProgress?.(0, total, tr('Kopia zapasowa logbooka'));
    await backupNow('before-import-diverlog');
  }
  const dives = new Map((await listClockDives()).map((d) => [d.id, d]));
  let times = 0;
  let gps = 0;
  let sites = 0;
  let i = 0;
  await inChunks(matches, async (m) => {
    onProgress?.(i++, total, tr('Uzupełniam nurkowania: godzina, GPS, miejsce'));
    const d = dives.get(m.diveId);
    if (!d || d.trashed) return;
    await setPhoneTime(d.id, m.dive.at, 'diverlog');
    times++;
    // GPS pointing to another country than the site's is dropped (DiverLog+ sometimes has the phone's position from elsewhere).
    const place = checkImportedPlace(m.dive);
    if (place.lat !== null && place.lon !== null && (overwriteGps || d.lat === null)) {
      await setDiveGps([d.id], place.lat, place.lon, 'diverlog', overwriteGps);
      gps++;
    }
    if (m.dive.siteName && d.siteId === null) {
      const c = place.catalog;
      await assignSiteByName([d.id], { name: m.dive.siteName, lat: c?.lat ?? place.lat, lon: c?.lon ?? place.lon, region: m.dive.region, country: place.cc, catalogId: c?.id ?? null });
      sites++;
    }
    if (m.dive.memo) await fillNotesIfEmpty(d.id, m.dive.memo);
  });
  diag('IMPORT', `DiverLog+: ${matches.length} dives, times ${times}, GPS ${gps}, sites ${sites}`);
  return { times, gps, sites };
}

/**
 * For each trip with imported phone times: the most common clock difference
 * found there, and the dives of that trip that still lack a phone time.
 */
export async function tripOffsets(matched: DiveCloudMatch[]): Promise<{ offsetMin: number; ids: number[] }[]> {
  const all = await listClockDives();
  const done = new Set(matched.map((m) => m.diveId));
  const groups = new Map<string, { offsets: number[]; trip: number[] }>();
  for (const m of matched) {
    const trip = tripDiveIds(all, m.diveId);
    const key = trip.join(',');
    const g = groups.get(key) ?? { offsets: [], trip };
    g.offsets.push(m.offsetMin);
    groups.set(key, g);
  }
  const out: { offsetMin: number; ids: number[] }[] = [];
  for (const g of groups.values()) {
    const counts = new Map<number, number>();
    for (const o of g.offsets) counts.set(o, (counts.get(o) ?? 0) + 1);
    const [offsetMin] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    const ids = all.filter((d) => g.trip.includes(d.id) && !d.choice && !d.trashed && !done.has(d.id)).map((d) => d.id);
    if (Math.abs(offsetMin) > 2 && ids.length) out.push({ offsetMin, ids });
  }
  return out;
}

export async function applyTripOffsets(groups: { offsetMin: number; ids: number[] }[]): Promise<number> {
  let n = 0;
  for (const g of groups) n += await applyClockOffset(g.ids, g.offsetMin, 'offset');
  return n;
}

/** Runs a DiveCloud import plan: updates matched dives, adds missing ones (own and other computers). */
export async function applyDiveCloudPlan(
  plan: DiveCloudPlan,
  texts: Map<ZxuDive, string>,
  onProgress?: ImportProgress,
): Promise<{ times: number; gps: number; sites: number; addedOwn: number; addedOther: number; sitesFound: number }> {
  return batchChanges(() => runPlan(plan, texts, onProgress));
}

async function runPlan(plan: DiveCloudPlan, texts: Map<ZxuDive, string>, report?: ImportProgress) {
  const started = Date.now();
  let lastLog = -1;
  const onProgress: ImportProgress = (done, total, phase) => {
    report?.(done, total, phase);
    // Every 10 dives in the log, so a stall shows where it happened.
    if (done % 10 === 0 && done !== lastLog) {
      lastLog = done;
      diag('IMPORT', `Saving ${done}/${total} (${phase}) after ${((Date.now() - started) / 1000).toFixed(1)} s`);
    }
  };
  const otherCount = [...plan.other.values()].reduce((n, l) => n + l.length, 0);
  const total = plan.matches.length + plan.addOwn.length + otherCount;
  let done = 0;
  onProgress?.(0, total, tr('Kopia zapasowa logbooka'));
  await backupNow('before-import-diverlog');
  const r = await applyDiveCloud(plan.matches, false, onProgress, total, true);
  done = plan.matches.length;
  for (const l of plan.learnSerial) await updateDevice(l.deviceId, { serial: Number(l.serial) });
  const add = async (deviceId: number, z: ZxuDive) => {
    const text = texts.get(z);
    if (!text) return false;
    const place = checkImportedPlace(z);
    if (place.dropped) diag('IMPORT', `GPS ${z.lat},${z.lon} of "${z.siteName}" (${z.region}) is in another country, dropped${place.catalog ? `, catalog ${place.catalog.id}` : ''}`);
    const id = await insertImportedDive(deviceId, zxuToRawDive(text, z), {
      lat: place.lat,
      lon: place.lon,
      siteName: z.siteName,
      region: z.region,
      memo: z.memo,
      source: 'diverlog',
      country: place.cc,
      catalog: place.catalog,
    });
    return id !== null;
  };
  let addedOwn = 0;
  await inChunks(plan.addOwn, async ({ dive, deviceId }) => {
    onProgress?.(done++, total, tr('Dodaję brakujące nurkowania z Twojego zegarka'));
    if (await add(deviceId, dive)) addedOwn++;
  });
  let addedOther = 0;
  for (const [serial, dives] of plan.other) {
    // A computer without a known serial: one "DiveCloud" computer for those files.
    const deviceId = serial ? await importedDevice(serial, dives[0]?.model ?? null) : (await upsertDevice('DiveCloud', `Aqualung ${dives[0]?.model ?? 'komputer'}`)).id;
    await inChunks(dives, async (z) => {
      onProgress?.(done++, total, serial === plan.ownSerial || plan.allOwn ? tr('Dodaję nurkowania z Twojego zegarka') : tr('Dodaję nurkowania z innego zegarka ({serial})', { serial: serial || '?' }));
      if (!(await add(deviceId, z))) return;
      if (serial === plan.ownSerial || plan.allOwn) addedOwn++;
      else addedOther++;
    });
  }
  // A new logbook from an account with several watches: show all of them, not only the main one.
  if (plan.allOwn && plan.other.size > 1) await setShowOtherComputers(true);
  // Sites that came with a name but no GPS: take the position from the world catalog when the match is sure.
  onProgress?.(total, total, tr('Szukam GPS po nazwach miejsc'));
  const named = (await listSites()).filter((x) => x.lat === null && x.diveCount > 0 && x.name.trim());
  let sitesFound = 0;
  if (named.length) {
    const sure = (await proposeSitePositions(named, await listDiveTimes())).filter((p) => p.confident && p.source === 'catalog');
    await inChunks(sure, async (p) => {
      await saveSite({ id: p.site.id, name: p.site.name, region: p.site.region, lat: p.lat, lon: p.lon, notes: p.site.notes, country: p.cc, catalogId: p.catalogId });
      sitesFound++;
    });
  }
  onProgress?.(total, total, tr('Gotowe'));
  diag('IMPORT', `DiveCloud plan: matched ${plan.matches.length}, added own ${addedOwn}, other ${addedOther}`);
  return { ...r, addedOwn, addedOther, sitesFound };
}
