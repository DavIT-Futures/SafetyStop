/** How a group's shared sites relate to mine (pure logic, no network). */
import { normalizeName } from '@/data/catalog';
import type { Site } from '@/db/database';

import type { SharedSite } from './groups';

export type MergeItem =
  /** My site of the same name has no GPS; a friend has it. */
  | { kind: 'fillGps'; shared: SharedSite; mine: Site }
  /** I don't have this site at all. */
  | { kind: 'new'; shared: SharedSite }
  /** I have it already (with GPS), or the friend's copy has nothing to add. */
  | { kind: 'have'; shared: SharedSite; mine: Site };

const sameName = (a: string, b: string) => normalizeName(a) === normalizeName(b);

/** How each friend's site relates to my sites. My own shared copies are skipped. */
export function planMerge(shared: SharedSite[], mine: Site[]): MergeItem[] {
  const out: MergeItem[] = [];
  const seenNew = new Set<string>();
  // Sites with GPS first, so a name shared twice is filled from a copy that has a position.
  const friends = shared.filter((s) => !s.isMine).sort((a, b) => Number(b.lat !== null) - Number(a.lat !== null));
  for (const s of friends) {
    const match = mine.find((m) => (s.catalogId && m.catalogId === s.catalogId) || sameName(m.name, s.name));
    if (match) {
      if (match.lat === null && s.lat !== null && s.lon !== null && !out.some((o) => o.kind === 'fillGps' && o.mine.id === match.id)) {
        out.push({ kind: 'fillGps', shared: s, mine: match });
      } else if (!out.some((o) => o.kind !== 'new' && o.mine.id === match.id)) {
        out.push({ kind: 'have', shared: s, mine: match });
      }
      continue;
    }
    const key = normalizeName(s.name);
    if (seenNew.has(key)) continue;
    seenNew.add(key);
    out.push({ kind: 'new', shared: s });
  }
  return out;
}

