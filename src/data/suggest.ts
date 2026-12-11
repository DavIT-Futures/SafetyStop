import { allCatalogSites, CatalogSite, normalizeName, splitCountry } from '@/data/catalog';

/** A site added by another user (community_sites), as far as hints need it. */
export type OtherUserSite = { id: string; name: string; region: string | null; cc: string | null };

export type NameSuggestion<S, C extends OtherUserSite = OtherUserSite> =
  | { kind: 'mine'; key: string; site: S; score: number }
  | { kind: 'catalog'; key: string; entry: CatalogSite; score: number }
  | { kind: 'community'; key: string; entry: C; score: number };

/** Small words that never name a place. */
/** Words too common in site names to find a site on their own. */
const GENERIC = new Set(['reef', 'point', 'wreck', 'wrak', 'rafa', 'rafy', 'dive', 'site', 'thila', 'giri', 'kandu', 'faru', 'bay', 'beach', 'plaza', 'zatoka', 'garden', 'north', 'south', 'east', 'west', 'polnoc', 'poludnie', 'jezioro', 'lake', 'island', 'wyspa']);

const FILLER = new Set(['w', 'na', 'z', 'ze', 'do', 'i', 'pod', 'przy', 'in', 'at', 'on', 'the', 'near', 'nurkowanie', 'dive', 'diving']);

/**
 * Hints for a dive without GPS, from its name: a word (or words) that is a
 * country in Polish or English narrows the search to that country, the other
 * words are matched with site names and their other names. Only hints: the
 * user picks one, nothing is saved here.
 */
export function suggestFromName<S extends { id: number; name: string; region: string | null; country?: string | null; catalogId?: string | null; communityId?: string | null }, C extends OtherUserSite = OtherUserSite>(
  text: string,
  /** Other text about the place (region, country) that may name the country. */
  extra: string,
  mine: S[],
  siteCountry: (s: S) => string | null,
  options: { limit?: number; skipSiteId?: number | null; community?: C[] } = {},
): { cc: string | null; rest: string; items: NameSuggestion<S, C>[] } {
  const { limit = 10, skipSiteId = null, community = [] } = options;
  const own = splitCountry(text);
  const cc = own.cc ?? (extra ? splitCountry(extra).cc : null);
  const raw = own.rest;
  const rest = normalizeName(raw)
    .split(' ')
    .filter((w) => w && !FILLER.has(w))
    .join(' ');
  if (rest.length < 3) return { cc, rest, items: [] };
  const query = rest.split(' ').filter((w) => w.length > 1);
  const weight = (w: string) => (GENERIC.has(w) ? 0.3 : 1);
  const total = query.reduce((n, w) => n + weight(w), 0);
  const same = (q: string, c: string) => q === c || (Math.min(q.length, c.length) >= 4 && (c.startsWith(q) || q.startsWith(c)));
  /**
   * How well a site's names fit the dive's name: the share of the dive's words
   * found in them (distinctive words weigh more than reef, thila, point…), a
   * little extra for covering the site's own name. 0 = not a single word fits.
   */
  const fit = (names: (string | null | undefined)[]) => {
    let best = 0;
    for (const n of names) {
      if (!n) continue;
      const norm = normalizeName(n);
      if (norm === rest) return 1.2;
      const words = norm.split(' ').filter((w) => w.length > 1);
      // A name of only generic words („? thila”) says nothing about the place.
      if (!words.some((w) => !GENERIC.has(w))) continue;
      const hit = query.filter((q) => words.some((w) => same(q, w))).reduce((m, q) => m + weight(q), 0);
      if (!hit) continue;
      const covered = words.filter((w) => query.some((q) => same(q, w))).length / words.length;
      best = Math.max(best, hit / (total || 1) + 0.1 * covered);
    }
    return best;
  };
  const items: NameSuggestion<S, C>[] = [];
  const taken = new Set<string>();
  // The same sources as the search box: my sites (also from groups), other users' sites and the world database.
  for (const s of mine) {
    if (s.id === skipSiteId || (cc && siteCountry(s) !== cc)) continue;
    const v = fit([s.name]);
    if (!v) continue;
    items.push({ kind: 'mine', key: `sm${s.id}`, site: s, score: v + 0.05 });
    if (s.catalogId) taken.add(s.catalogId);
    if (s.communityId) taken.add(`u:${s.communityId}`);
  }
  for (const c of community) {
    if (taken.has(`u:${c.id}`) || (cc && c.cc !== cc)) continue;
    const v = fit([c.name]);
    if (v) items.push({ kind: 'community', key: `su${c.id}`, entry: c, score: v + 0.02 });
  }
  for (const e of allCatalogSites()) {
    if ((cc && e.cc !== cc) || taken.has(e.id)) continue;
    const v = fit([e.name, ...e.aliases]);
    if (v) items.push({ kind: 'catalog', key: `sc${e.id}`, entry: e, score: v + (e.diveSite ? 0.01 : 0) });
  }
  return { cc, rest, items: items.sort((a, b) => b.score - a.score).slice(0, limit) };
}
