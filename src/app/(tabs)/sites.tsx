import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { SiteMap, SiteMapHandle } from '@/components/SiteMap';
import { Button, Empty } from '@/components/ui';
import { catalogById, catalogInfo } from '@/data/catalog';
import { adoptCatalogSite, listDivePoints, listSites } from '@/db/database';
import { useQuery } from '@/db/store';
import { distanceKm } from '@/dive/analysis';
import { formatDate } from '@/dive/summary';
import { formatDistance, getPosition, Position } from '@/location';
import { colors, space } from '@/theme';

export default function SitesScreen() {
  const sites = useQuery(listSites);
  const divePoints = useQuery(listDivePoints);
  const [position, setPosition] = useState<Position | null>(null);
  const [mode, setMode] = useState<'list' | 'map'>('list');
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

  const items = useMemo(
    () =>
      (sites.data ?? []).map((s) => ({
        site: s,
        km: position && s.lat !== null && s.lon !== null ? distanceKm(position, { lat: s.lat, lon: s.lon }) : null,
      })),
    [sites.data, position],
  );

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
          initial={position ? { lat: position.lat, lon: position.lon, zoom: 9 } : null}
          onAdopt={adopt}
          onOpenSite={(id) => router.push({ pathname: '/site-edit', params: { id: String(id) } })}
        />
      </>
    );
  }

  return (
    <>
      {header}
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
        ListFooterComponent={
          <Text style={styles.footer}>
            Baza miejsc świata: {catalogInfo().count} miejsc · © OpenStreetMap contributors (ODbL) · {catalogInfo().generated}
          </Text>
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
  footer: { color: colors.muted, fontSize: 11, textAlign: 'center', marginTop: space.l, opacity: 0.7 },
  toggle: { flexDirection: 'row', marginLeft: space.l, backgroundColor: colors.surface, borderRadius: 10, padding: 3, gap: 3 },
  toggleItem: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 5, paddingHorizontal: 10, borderRadius: 8 },
  toggleActive: { backgroundColor: colors.accent },
  toggleText: { color: colors.muted, fontSize: 13, fontWeight: '700' },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: space.l, paddingHorizontal: space.l },
});
