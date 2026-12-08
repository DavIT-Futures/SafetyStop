import { addPosition, assignSiteByName, listDiveTimes, listPositions, localNow, setDiveGps } from '@/db/database';
import { diag } from '@/diagnostics';
import { getPosition } from '@/location';

import { Fix, matchFixes, MatchResult } from './gpsImport';

/** Writes matched positions (and site names) into the logbook. Returns how many dives changed. */
export async function applyMatches(matches: MatchResult[], source: string, overwrite: boolean): Promise<{ gps: number; sites: number }> {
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
