import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { SiteMap, SiteMapHandle } from '@/components/SiteMap';
import { Button, Empty } from '@/components/ui';
import { catalogById, catalogInfo, CatalogSite, normalizeName, searchCatalog, typeLabel } from '@/data/catalog';
import { adoptCatalogSite, listDivePoints, listSites, Site } from '@/db/database';
import { useQuery } from '@/db/store';
import { distanceKm } from '@/dive/analysis';
import { flag } from '@/dive/stats';
import { formatDate } from '@/dive/summary';
import { formatDistance, getPosition, Position } from '@/location';
import { colors, space } from '@/theme';

type ListItem =
  | { kind: 'mine'; key: string; site: Site; km: number | null }
  | { kind: 'header'; key: string; title: string }
  | { kind: 'catalog'; key: string; entry: CatalogSite; km: number | null }
  | { kind: 'none'; key: string; text: string };

export default function SitesScreen() {
  const sites = useQuery(listSites);
  const divePoints = useQuery(listDivePoints);
  const [position, setPosition] = useState<Position | null>(null);
  const [mode, setMode] = useState<'list' | 'map'>('list');
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [focus, setFocus] = useState<{ lat: number; lon: number; zoom: number } | null>(null);
  const map = useRef<SiteMapHandle>(null);

  useEffect(() => {
    getPosition().then(setPosition);
  }, []);

  const points = useMemo(
    () => (divePoints.data ?? []).map((d) => ({ lat: d.lat, lon: d.lon, label: `Nurkowanie ${formatDate(d.datetime)} (bez miejsca)` })),
    [divePoints.data],
  );

  const adopt = async (id: string) => {
    const entry = catalogById(id);
    if (!entry) return;
    await adoptCatalogSite(entry);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    Alert.alert('Dodano do moich miejsc', entry.name);
  };

  const showOnMap = (lat: number, lon: number) => {
    setFocus({ lat, lon, zoom: 13 });
    setMode('map');
  };

  const items = useMemo((): ListItem[] => {
    const all = sites.data ?? [];
    const km = (lat: number | null, lon: number | null) =>
      position && lat !== null && lon !== null ? distanceKm(position, { lat, lon }) : null;
    const q = normalizeName(deferredQuery.trim());
    if (!q) return all.map((s) => ({ kind: 'mine', key: `m${s.id}`, site: s, km: km(s.lat, s.lon) }));

    const mine = all.filter((s) => normalizeName(`${s.name} ${s.region ?? ''}`).includes(q));
    const adopted = new Set(all.map((s) => s.catalogId).filter(Boolean));
    const catalog = searchCatalog(deferredQuery, { near: position, limit: 25 }).filter((m) => !adopted.has(m.item.id));
    const out: ListItem[] = [{ kind: 'header', key: 'h-mine', title: `Moje miejsca (${mine.length})` }];
    if (mine.length) out.push(...mine.map((s): ListItem => ({ kind: 'mine', key: `m${s.id}`, site: s, km: km(s.lat, s.lon) })));
    else out.push({ kind: 'none', key: 'n-mine', text: 'Nie masz jeszcze takiego miejsca.' });
    out.push({ kind: 'header', key: 'h-cat', title: `Baza świata (${catalog.length}${catalog.length === 25 ? '+' : ''})` });
    if (catalog.length) out.push(...catalog.map((m): ListItem => ({ kind: 'catalog', key: `c${m.item.id}`, entry: m.item, km: km(m.item.lat, m.item.lon) })));
    else out.push({ kind: 'none', key: 'n-cat', text: 'Brak w bazie. Dodaj własne miejsce przyciskiem +.' });
    return out;
  }, [sites.data, position, deferredQuery]);

  const header = (
    <Stack.Screen
      options={{
        headerLeft: () => (
          <View style={styles.toggle}>
            {(['list', 'map'] as const).map((m) => (
              <Pressable key={m} onPress={() => setMode(m)} style={[styles.toggleItem, mode === m && styles.toggleActive]}>
                <Ionicons name={m === 'list' ? 'list' : 'map'} size={16} color={mode === m ? colors.onAccent : colors.muted} />
                <Text style={[styles.toggleText, mode === m && { color: colors.onAccent }]}>{m === 'list' ? 'Lista' : 'Mapa'}</Text>
              </Pressable>
            ))}
          </View>
        ),
        headerTitle: '',
        headerRight: () => (
          <View style={styles.headerRight}>
            {mode === 'map' && position ? (
              <Pressable onPress={() => map.current?.centerOn(position.lat, position.lon, 11)} hitSlop={12}>
                <Ionicons name="locate" size={24} color={colors.accent} />
              </Pressable>
            ) : null}
            <Pressable onPress={() => router.push('/site-edit')} hitSlop={12}>
              <Ionicons name="add" size={26} color={colors.accent} />
            </Pressable>
          </View>
        ),
      }}
    />
  );

  if (mode === 'map') {
    return (
      <>
        {header}
        <SiteMap
          ref={map}
          catalog
          mySites={sites.data}
          divePoints={points}
          initial={focus ?? (position ? { lat: position.lat, lon: position.lon, zoom: 9 } : null)}
          onAdopt={adopt}
          onOpenSite={(id) => router.push({ pathname: '/site-edit', params: { id: String(id) } })}
        />
      </>
    );
  }

  return (
    <>
      {header}
      <View style={styles.screen}>
        <View style={styles.searchBox}>
          <Ionicons name="search" size={18} color={colors.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Szukaj: Manta Point, Malediwy…"
            placeholderTextColor={colors.muted}
            style={styles.searchInput}
            autoCorrect={false}
            returnKeyType="search"
            clearButtonMode="while-editing"
          />
          {query ? (
            <Pressable onPress={() => setQuery('')} hitSlop={10}>
              <Ionicons name="close-circle" size={18} color={colors.muted} />
            </Pressable>
          ) : null}
        </View>
        <FlatList
          style={styles.screen}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          data={items}
          keyExtractor={(i) => i.key}
          ListEmptyComponent={
            sites.loading ? undefined : (
              <Empty
                icon="location-outline"
                title="Brak zapisanych miejsc"
                text="Wpisz nazwę u góry, żeby znaleźć miejsce w bazie świata, albo dodaj własne z GPS z łodzi."
              >
                <Button title="Dodaj miejsce" icon="add" onPress={() => router.push('/site-edit')} />
              </Empty>
            )
          }
          ListFooterComponent={
            <Text style={styles.footer}>
              Baza miejsc świata: {catalogInfo().count} miejsc · © OpenStreetMap contributors (ODbL), GeoNames (CC BY 4.0) · {catalogInfo().generated}
            </Text>
          }
          renderItem={({ item }) => {
            if (item.kind === 'header') return <Text style={styles.section}>{item.title}</Text>;
            if (item.kind === 'none') return <Text style={styles.none}>{item.text}</Text>;
            if (item.kind === 'catalog') {
              const e = item.entry;
              return (
                <Pressable style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]} onPress={() => showOnMap(e.lat, e.lon)}>
                  <Text style={styles.flag}>{flag(e.cc)}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{e.name}</Text>
                    <Text style={styles.meta}>
                      {[e.country, typeLabel(e.type), e.maxDepth ? `do ${e.maxDepth} m` : null, item.km !== null ? formatDistance(item.km) : null]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  </View>
                  <Pressable onPress={() => adopt(e.id)} hitSlop={10} style={styles.addBtn}>
                    <Ionicons name="add" size={20} color={colors.onAccent} />
                  </Pressable>
                </Pressable>
              );
            }
            return (
              <Pressable
                style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
                onPress={() => router.push({ pathname: '/site-edit', params: { id: String(item.site.id) } })}
              >
                <Ionicons name="location" size={22} color={item.site.lat !== null ? colors.accent : colors.muted} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{item.site.name}</Text>
                  <Text style={styles.meta}>
                    {[
                      item.site.lat === null ? 'brak GPS' : null,
                      item.site.region,
                      `${item.site.diveCount} nurk.`,
                      item.site.lastDive ? `ostatnio ${formatDate(item.site.lastDive)}` : null,
                      item.km !== null ? formatDistance(item.km) : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.muted} />
              </Pressable>
            );
          }}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: space.l, paddingBottom: 40 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.m,
    marginBottom: space.s,
  },
  name: { color: colors.text, fontSize: 16, fontWeight: '600' },
  meta: { color: colors.muted, fontSize: 13, marginTop: 2 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    marginHorizontal: space.l,
    marginTop: space.s,
    marginBottom: space.s,
    paddingHorizontal: space.m,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchInput: { flex: 1, color: colors.text, fontSize: 16, paddingVertical: 10 },
  section: { color: colors.muted, fontSize: 13, fontWeight: '700', marginTop: space.m, marginBottom: space.s, textTransform: 'uppercase' },
  none: { color: colors.muted, fontSize: 14, marginBottom: space.s },
  flag: { fontSize: 22, width: 26, textAlign: 'center' },
  addBtn: { backgroundColor: colors.accent, borderRadius: 16, width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  footer: { color: colors.muted, fontSize: 11, textAlign: 'center', marginTop: space.l, opacity: 0.7 },
  toggle: { flexDirection: 'row', marginLeft: space.l, backgroundColor: colors.surface, borderRadius: 10, padding: 3, gap: 3 },
  toggleItem: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 5, paddingHorizontal: 10, borderRadius: 8 },
  toggleActive: { backgroundColor: colors.accent },
  toggleText: { color: colors.muted, fontSize: 13, fontWeight: '700' },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: space.l, paddingHorizontal: space.l },
});
