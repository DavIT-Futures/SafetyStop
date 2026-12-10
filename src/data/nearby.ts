import type { CommunitySite } from '@/cloud/community';
import { CatalogSite, nearestCatalog, normalizeName, searchCatalog } from '@/data/catalog';
import type { Site } from '@/db/database';
import { distanceKm } from '@/dive/analysis';

/** A place to choose for a dive: my site, the world catalog or a site shared by another user. */
export type Choice =
  | { kind: 'mine'; key: string; site: Site; km: number | null }
  | { kind: 'catalog'; key: string; entry: CatalogSite; km: number | null }
  | { kind: 'community'; key: string; entry: CommunitySite; km: number | null };

/** Catalog and community ids I already have (taken from there, or my own shared site). */
const taken = (mine: Site[]) => new Set(mine.flatMap((s) => [s.catalogId, s.communityId ? `u:${s.communityId}` : null]).filter(Boolean) as string[]);

/**
 * Nearest places around a position, closest first, without those I already
 * have (taken from the catalog or from the community).
 */
export function nearbyChoices(
  pos: { lat: number; lon: number },
  mine: Site[],
  community: CommunitySite[],
  options: { limit: number; maxKm: number; withMine?: boolean },
): Choice[] {
  const { limit, maxKm, withMine = true } = options;
  const have = taken(mine);
  const out: Choice[] = [];
  if (withMine) {
    for (const s of mine) {
      if (s.lat === null || s.lon === null) continue;
      const km = distanceKm(pos, { lat: s.lat, lon: s.lon });
      if (km <= maxKm) out.push({ kind: 'mine', key: `m${s.id}`, site: s, km });
    }
  }
  for (const c of community) {
    if (have.has(`u:${c.id}`) || Math.abs(c.lat - pos.lat) > maxKm / 100) continue;
    const km = distanceKm(pos, c);
    if (km <= maxKm) out.push({ kind: 'community', key: `u${c.id}`, entry: c, km });
  }
  for (const n of nearestCatalog(pos, limit + have.size, maxKm)) {
    if (!have.has(n.item.id)) out.push({ kind: 'catalog', key: `c${n.item.id}`, entry: n.item, km: n.km });
  }
  return out.sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity)).slice(0, limit);
}

/** Catalog and community sites matching a typed name (closer first when the position is known). */
export function searchChoices(query: string, near: { lat: number; lon: number } | null, mine: Site[], community: CommunitySite[], limit: number): Choice[] {
  const have = taken(mine);
  const q = normalizeName(query);
  const users: Choice[] = q.length < 2 ? [] : community
    .filter((c) => !have.has(`u:${c.id}`) && normalizeName(`${c.name} ${c.region ?? ''}`).includes(q))
    .map((c) => ({ kind: 'community' as const, key: `u${c.id}`, entry: c, km: near ? distanceKm(near, c) : null }))
    .sort((a, b) => (a.km ?? 0) - (b.km ?? 0))
    .slice(0, limit);
  const catalog: Choice[] = searchCatalog(query, { near, limit })
    .filter((m) => !have.has(m.item.id))
    .map((m) => ({ kind: 'catalog' as const, key: `c${m.item.id}`, entry: m.item, km: Number.isFinite(m.km) ? m.km : null }));
  return [...users, ...catalog].slice(0, limit);
}
