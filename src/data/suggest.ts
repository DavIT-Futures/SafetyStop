import { CatalogSite, nameScore, normalizeName, searchCatalog, splitCountry } from '@/data/catalog';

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
  const { limit = 5, skipSiteId = null, community = [] } = options;
  const own = splitCountry(text);
  const cc = own.cc ?? (extra ? splitCountry(extra).cc : null);
  const raw = own.rest;
  const rest = normalizeName(raw)
    .split(' ')
    .filter((w) => w && !FILLER.has(w))
    .join(' ');
  if (rest.length < 3) return { cc, rest, items: [] };
  const items: NameSuggestion<S, C>[] = [];
  const taken = new Set<string>();
  const seenMine = new Set<number>();
  const score = (q: string, name: string, region: string | null) => Math.max(nameScore(q, name), region ? nameScore(q, `${name} ${region}`) : 0);
  // The same sources as the search box: my sites (also from groups), other users' sites and the world database.
  const search = (q: string, minScore: number, factor = 1) => {
    for (const s of mine) {
      if (s.id === skipSiteId || seenMine.has(s.id) || (cc && siteCountry(s) !== cc)) continue;
      const v = score(q, s.name, s.region);
      if (v < minScore) continue;
      seenMine.add(s.id);
      items.push({ kind: 'mine', key: `sm${s.id}`, site: s, score: (v + 0.05) * factor });
      if (s.catalogId) taken.add(s.catalogId);
      if (s.communityId) taken.add(`u:${s.communityId}`);
    }
    for (const c of community) {
      if (taken.has(`u:${c.id}`) || (cc && c.cc !== cc)) continue;
      const v = score(q, c.name, c.region);
      if (v < minScore) continue;
      taken.add(`u:${c.id}`);
      items.push({ kind: 'community', key: `su${c.id}`, entry: c, score: v * factor });
    }
    const catalog = searchCatalog(q, { limit: cc ? 3000 : limit * 3, minScore }).filter((m) => (!cc || m.item.cc === cc) && !taken.has(m.item.id));
    for (const m of catalog.slice(0, limit * 2)) {
      taken.add(m.item.id);
      items.push({ kind: 'catalog', key: `sc${m.item.id}`, entry: m.item, score: m.score * factor });
    }
  };
  search(rest, 0.45);
  // Nothing for the whole name („Abu Dabab plaża 3”): try its distinctive words one by one.
  if (!items.length) {
    for (const w of rest.split(' ')) if (w.length >= 4 && !GENERIC.has(w)) search(w, 0.7, 0.8);
  }
  return { cc, rest, items: items.sort((a, b) => b.score - a.score).slice(0, limit) };
}
