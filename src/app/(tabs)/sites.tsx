import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button, Empty } from '@/components/ui';
import { listSites } from '@/db/database';
import { useQuery } from '@/db/store';
import { distanceKm } from '@/dive/analysis';
import { formatDate } from '@/dive/summary';
import { formatDistance, getPosition, Position } from '@/location';
import { colors, space } from '@/theme';

export default function SitesScreen() {
  const sites = useQuery(listSites);
  const [position, setPosition] = useState<Position | null>(null);

  useEffect(() => {
    getPosition().then(setPosition);
  }, []);

  const items = useMemo(
    () =>
      (sites.data ?? []).map((s) => ({
        site: s,
        km: position && s.lat !== null && s.lon !== null ? distanceKm(position, { lat: s.lat, lon: s.lon }) : null,
      })),
    [sites.data, position],
  );

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable onPress={() => router.push('/site-edit')} hitSlop={12} style={{ paddingHorizontal: space.l }}>
              <Ionicons name="add" size={26} color={colors.accent} />
            </Pressable>
          ),
        }}
      />
      <FlatList
        style={styles.screen}
        contentContainerStyle={styles.content}
        data={items}
        keyExtractor={(i) => String(i.site.id)}
        ListEmptyComponent={
          sites.loading ? undefined : (
            <Empty
              icon="location-outline"
              title="Brak zapisanych miejsc"
              text="Dodaj miejsce raz, z GPS z łodzi, a przy kolejnych nurkowaniach wybierzesz je jednym stuknięciem."
            >
              <Button title="Dodaj miejsce" icon="add" onPress={() => router.push('/site-edit')} />
            </Empty>
          )
        }
        renderItem={({ item }) => (
          <Pressable
            style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
            onPress={() => router.push({ pathname: '/site-edit', params: { id: String(item.site.id) } })}
          >
            <Ionicons name="location" size={22} color={item.site.lat !== null ? colors.accent : colors.muted} />
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{item.site.name}</Text>
              <Text style={styles.meta}>
                {[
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
        )}
      />
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.l, paddingBottom: 40 },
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
});
