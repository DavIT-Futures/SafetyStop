import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button } from '@/components/ui';
import { countUnassignedOnDay, getDive, listSites, setSiteForDay, Site, updateDive } from '@/db/database';
import { useQuery } from '@/db/store';
import { distanceKm } from '@/dive/analysis';
import { formatDistance, getPosition, Position } from '@/location';
import { colors, space } from '@/theme';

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

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (sites.data ?? [])
      .filter((s) => !q || s.name.toLowerCase().includes(q) || (s.region ?? '').toLowerCase().includes(q))
      .map((s) => ({
        site: s,
        km: position && s.lat !== null && s.lon !== null ? distanceKm(position, { lat: s.lat, lon: s.lon }) : null,
      }));
    if (position) list.sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity));
    return list;
  }, [sites.data, query, position]);

  const choose = async (site: Site | null) => {
    await updateDive(id, { siteId: site?.id ?? null });
    const datetime = dive.data?.datetime;
    if (site && datetime) {
      const others = await countUnassignedOnDay(datetime, id);
      if (others > 0) {
        Alert.alert(
          'Inne nurkowania z tego dnia',
          `${others} ${others === 1 ? 'nurkowanie' : 'nurkowania'} z tego dnia nie ma miejsca. Ustawić „${site.name}” także dla nich?`,
          [
            { text: 'Tylko to', style: 'cancel', onPress: () => router.back() },
            {
              text: 'Wszystkie',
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
          placeholder="Szukaj miejsca"
          placeholderTextColor={colors.muted}
          value={query}
          onChangeText={setQuery}
          autoFocus={false}
        />
      </View>

      <Button
        title={query.trim() ? `Dodaj „${query.trim()}”` : 'Nowe miejsce'}
        icon="add"
        onPress={() => router.push({ pathname: '/site-edit', params: { diveId: String(id), name: query.trim() } })}
      />

      <FlatList
        data={items}
        keyExtractor={(i) => String(i.site.id)}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingVertical: space.m }}
        ListHeaderComponent={
          dive.data?.siteId ? (
            <Pressable style={styles.row} onPress={() => choose(null)}>
              <Ionicons name="close-circle-outline" size={22} color={colors.muted} />
              <Text style={[styles.name, { color: colors.muted }]}>Usuń miejsce z nurkowania</Text>
            </Pressable>
          ) : undefined
        }
        ListEmptyComponent={
          sites.loading ? undefined : <Text style={styles.empty}>{query ? 'Brak pasujących miejsc.' : 'Nie masz jeszcze zapisanych miejsc.'}</Text>
        }
        renderItem={({ item }) => {
          const selected = item.site.id === dive.data?.siteId;
          return (
            <Pressable style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]} onPress={() => choose(item.site)}>
              <Ionicons name={selected ? 'checkmark-circle' : 'location-outline'} size={22} color={selected ? colors.accent : colors.muted} />
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{item.site.name}</Text>
                <Text style={styles.meta}>
                  {[item.site.region, item.km !== null ? formatDistance(item.km) : null, `${item.site.diveCount} nurk.`].filter(Boolean).join(' · ')}
                </Text>
              </View>
            </Pressable>
          );
        }}
      />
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
});
