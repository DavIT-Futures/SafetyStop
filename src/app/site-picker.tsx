import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, SectionList, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button } from '@/components/ui';
import { CatalogSite, nearestCatalog, searchCatalog, typeLabel } from '@/data/catalog';
import { adoptCatalogSite, countUnassignedOnDay, getDive, listSites, setSiteForDay, Site, updateDive } from '@/db/database';
import { useQuery } from '@/db/store';
import { distanceKm } from '@/dive/analysis';
import { formatDistance, getPosition, Position } from '@/location';
import { colors, space } from '@/theme';

import { plural, tr } from '@/i18n';

type PickerItem =
  | { kind: 'mine'; site: Site; km: number | null }
  | { kind: 'catalog'; entry: CatalogSite; km: number | null };
type PickerSection = { key: string; title: string; data: PickerItem[] };

/** Pick (or create) the site of a dive. Nearest sites first when GPS is available. */
export default function SitePicker() {
  const { diveId } = useLocalSearchParams<{ diveId: string }>();
  const id = Number(diveId);
  const sites = useQuery(listSites);
  const dive = useQuery(() => getDive(id), [id]);
  const [query, setQuery] = useState('');
  const [position, setPosition] = useState<Position | null>(null);

  useEffect(() => {
    getPosition().then(setPosition);
  }, []);

  // The dive's own GPS beats the phone's current position.
  const divePos = dive.data?.lat != null && dive.data?.lon != null ? { lat: dive.data.lat, lon: dive.data.lon } : null;
  const ref = divePos ?? position;

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (sites.data ?? [])
      .filter((s) => !q || s.name.toLowerCase().includes(q) || (s.region ?? '').toLowerCase().includes(q))
      .map((s) => ({
        site: s,
        km: ref && s.lat !== null && s.lon !== null ? distanceKm(ref, { lat: s.lat, lon: s.lon }) : null,
      }));
    if (ref) list.sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity));
    return list;
  }, [sites.data, query, ref?.lat, ref?.lon]); // eslint-disable-line react-hooks/exhaustive-deps

  const deferredQuery = useDeferredValue(query);
  const catalogItems = useMemo(() => {
    const taken = new Set((sites.data ?? []).map((s) => s.catalogId).filter(Boolean));
    const q = deferredQuery.trim();
    const found = q.length >= 2 ? searchCatalog(q, { near: ref, limit: 15 }) : ref ? nearestCatalog(ref, 15, 50) : [];
    return found.filter((f) => !taken.has(f.item.id));
  }, [sites.data, deferredQuery, ref?.lat, ref?.lon]); // eslint-disable-line react-hooks/exhaustive-deps

  const chooseCatalog = async (entry: CatalogSite) => {
    const siteId = await adoptCatalogSite(entry);
    await choose({ id: siteId, name: entry.name } as Site);
  };

  const choose = async (site: Pick<Site, 'id' | 'name'> | null) => {
    await updateDive(id, { siteId: site?.id ?? null });
    const datetime = dive.data?.datetime;
    if (site && datetime) {
      const others = await countUnassignedOnDay(datetime, id);
      if (others > 0) {
        Alert.alert(
          tr('Inne nurkowania z tego dnia'),
          tr('{others} {v} z tego dnia nie ma miejsca. Ustawić „{name}” także dla nich?', { others, v: plural(others, 'nurkowanie', 'nurkowania', 'nurkowań'), name: site.name }),
          [
            { text: tr('Tylko to'), style: 'cancel', onPress: () => router.back() },
            {
              text: tr('Wszystkie'),
              onPress: async () => {
                await setSiteForDay(datetime, site.id);
                router.back();
              },
            },
          ],
        );
        return;
      }
    }
    router.back();
  };

  return (
    <View style={styles.screen}>
      <View style={styles.search}>
        <Ionicons name="search" size={18} color={colors.muted} />
        <TextInput
          style={styles.searchInput}
          placeholder={tr('Szukaj miejsca')}
          placeholderTextColor={colors.muted}
          value={query}
          onChangeText={setQuery}
          autoFocus={false}
        />
      </View>

      <Button
        title={query.trim() ? tr('Dodaj „{trim}”', { trim: query.trim() }) : tr('Nowe miejsce')}
        icon="add"
        onPress={() => router.push({ pathname: '/site-edit', params: { diveId: String(id), name: query.trim() } })}
      />

      <SectionList<PickerItem, PickerSection>
        sections={(
          [
          { key: 'mine', title: tr('Moje miejsca'), data: items.map((i) => ({ kind: 'mine' as const, ...i })) },
          {
            key: 'catalog',
            title: query.trim() ? tr('Baza miejsc świata') : ref ? tr('W pobliżu (baza miejsc świata)') : tr('Baza miejsc świata'),
            data: catalogItems.map((c) => ({ kind: 'catalog' as const, entry: c.item, km: Number.isFinite(c.km) ? c.km : null })),
          },
          ] as PickerSection[]
        ).filter((sec) => sec.data.length > 0)}
        keyExtractor={(item) => (item.kind === 'mine' ? `m${item.site.id}` : item.entry.id)}
        keyboardShouldPersistTaps="handled"
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ paddingVertical: space.m }}
        renderSectionHeader={({ section }) => <Text style={styles.sectionTitle}>{section.title}</Text>}
        ListHeaderComponent={
          dive.data?.siteId ? (
            <Pressable style={styles.row} onPress={() => choose(null)}>
              <Ionicons name="close-circle-outline" size={22} color={colors.muted} />
              <Text style={[styles.name, { color: colors.muted }]}>{tr('Usuń miejsce z nurkowania')}</Text>
            </Pressable>
          ) : undefined
        }
        ListEmptyComponent={
          sites.loading ? undefined : (
            <Text style={styles.empty}>{query ? tr('Brak pasujących miejsc. Dodaj je jako nowe.') : tr('Brak miejsc w pobliżu.')}</Text>
          )
        }
        renderItem={({ item }) => {
          if (item.kind === 'catalog') {
            const e = item.entry;
            return (
              <Pressable style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]} onPress={() => chooseCatalog(e)}>
                <Ionicons name="globe-outline" size={22} color={colors.muted} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{e.name}</Text>
                  <Text style={styles.meta}>
                    {[e.country, typeLabel(e.type), e.maxDepth ? tr('do {maxDepth} m', { maxDepth: e.maxDepth }) : null, item.km !== null ? formatDistance(item.km) : null]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
                <Ionicons name="add-circle-outline" size={22} color={colors.accent} />
              </Pressable>
            );
          }
          const selected = item.site.id === dive.data?.siteId;
          return (
            <Pressable style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]} onPress={() => choose(item.site)}>
              <Ionicons name={selected ? 'checkmark-circle' : 'location'} size={22} color={selected ? colors.accent : colors.warning} />
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{item.site.name}</Text>
                <Text style={styles.meta}>
                  {[item.site.region, item.km !== null ? formatDistance(item.km) : null, tr('{n} nurk.', { n: item.site.diveCount })].filter(Boolean).join(' · ')}
                </Text>
              </View>
            </Pressable>
          );
        }}
      />
      <Text style={styles.attribution}>{tr('Baza miejsc: © OpenStreetMap contributors (ODbL)')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background, padding: space.l, gap: space.m },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: space.m,
  },
  searchInput: { flex: 1, color: colors.text, fontSize: 16, paddingVertical: 12 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingVertical: space.m,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  name: { color: colors.text, fontSize: 16, fontWeight: '600' },
  meta: { color: colors.muted, fontSize: 13, marginTop: 2 },
  empty: { color: colors.muted, textAlign: 'center', marginTop: space.xl },
  sectionTitle: { color: colors.muted, fontSize: 13, fontWeight: '700', textTransform: 'uppercase', marginTop: space.m, marginBottom: 4 },
  attribution: { color: colors.muted, fontSize: 10, textAlign: 'center', opacity: 0.7 },
});
