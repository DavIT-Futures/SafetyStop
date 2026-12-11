import { CatalogSite, nameScore, normalizeName, searchCatalog, splitCountry } from '@/data/catalog';

export type NameSuggestion<S> = { kind: 'mine'; key: string; site: S; score: number } | { kind: 'catalog'; key: string; entry: CatalogSite; score: number };

/** Small words that never name a place. */
const FILLER = new Set(['w', 'na', 'z', 'ze', 'do', 'i', 'pod', 'przy', 'in', 'at', 'on', 'the', 'near', 'nurkowanie', 'dive', 'diving']);

/**
 * Hints for a dive without GPS, from its name: a word (or words) that is a
 * country in Polish or English narrows the search to that country, the other
 * words are matched with site names and their other names. Only hints: the
 * user picks one, nothing is saved here.
 */
export function suggestFromName<S extends { id: number; name: string; region: string | null; country?: string | null; catalogId?: string | null }>(
  text: string,
  /** Other text about the place (region, country) that may name the country. */
  extra: string,
  mine: S[],
  siteCountry: (s: S) => string | null,
  options: { limit?: number; skipSiteId?: number | null } = {},
): { cc: string | null; rest: string; items: NameSuggestion<S>[] } {
  const { limit = 5, skipSiteId = null } = options;
  const own = splitCountry(text);
  const cc = own.cc ?? (extra ? splitCountry(extra).cc : null);
  const raw = own.rest;
  const rest = normalizeName(raw)
    .split(' ')
    .filter((w) => w && !FILLER.has(w))
    .join(' ');
  if (rest.length < 3) return { cc, rest, items: [] };
  const items: NameSuggestion<S>[] = [];
  const taken = new Set<string>();
  for (const s of mine) {
    if (s.id === skipSiteId) continue;
    if (cc && siteCountry(s) !== cc) continue;
    const score = Math.max(nameScore(rest, s.name), s.region ? nameScore(rest, `${s.name} ${s.region}`) : 0);
    if (score >= 0.45) {
      items.push({ kind: 'mine', key: `sm${s.id}`, site: s, score: score + 0.05 });
      if (s.catalogId) taken.add(s.catalogId);
    }
  }
  const catalog = searchCatalog(rest, { limit: cc ? 3000 : limit * 3, minScore: 0.45 }).filter((m) => (!cc || m.item.cc === cc) && !taken.has(m.item.id));
  for (const m of catalog.slice(0, limit * 2)) items.push({ kind: 'catalog', key: `sc${m.item.id}`, entry: m.item, score: m.score });
  return { cc, rest, items: items.sort((a, b) => b.score - a.score).slice(0, limit) };
}
