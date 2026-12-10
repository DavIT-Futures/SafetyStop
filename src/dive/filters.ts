export type FilterOption = { key: string; label: string; count: number };

/** Counts values of items into options: most first, or by key descending (years). */
export function countOptions<T>(items: T[], valueOf: (item: T) => { key: string; label: string } | null, byKeyDesc = false): FilterOption[] {
  const counts = new Map<string, FilterOption>();
  for (const item of items) {
    const v = valueOf(item);
    if (!v) continue;
    const o = counts.get(v.key) ?? { ...v, count: 0 };
    o.count++;
    counts.set(v.key, o);
  }
  return [...counts.values()].sort((a, b) => (byKeyDesc ? b.key.localeCompare(a.key) : b.count - a.count || a.label.localeCompare(b.label)));
}
