import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import * as Location from 'expo-location';
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { communityProblem, syncCommunity } from '@/cloud/community';

import { Button, Card } from '@/components/ui';
import { searchCatalog, typeLabel } from '@/data/catalog';
import { deleteSite, getSite, saveSite, updateDive } from '@/db/database';
import { distanceKm } from '@/dive/analysis';
import { describePosition, formatDistance, getPosition, Position } from '@/location';
import { setPickHandler } from '@/map/pickStore';
import { colors, space } from '@/theme';

import { tr } from '@/i18n';

/** Create or edit a dive site. With diveId, the new site is assigned to that dive. */
export default function SiteEdit() {
  const params = useLocalSearchParams<{ id?: string; diveId?: string; name?: string }>();
  const siteId = params.id ? Number(params.id) : undefined;
  const diveId = params.diveId ? Number(params.diveId) : undefined;

  const [name, setName] = useState(params.name ?? '');
  const [region, setRegion] = useState('');
  const [notes, setNotes] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lon: number; accuracy: number | null } | null>(null);
  const [locating, setLocating] = useState(!siteId);
  const [saving, setSaving] = useState(false);
  const [catalogId, setCatalogId] = useState<string | null>(null);
  const [country, setCountry] = useState<string | null>(null);
  const [geocoded, setGeocoded] = useState<{ lat: number; lon: number; label: string }[] | null>(null);
  const [geocoding, setGeocoding] = useState(false);
  const [phone, setPhone] = useState<Position | null>(null);
  // New sites are shared with everyone by default; older ones only after the user says so.
  const [share, setShare] = useState(!siteId);

  useEffect(() => {
    getPosition().then(setPhone);
  }, []);

  // Name → known places in the world catalog (closest to the phone first).
  const typedName = useDeferredValue(name);
  const matches = useMemo(() => {
    if (typedName.trim().length < 3) return [];
    return searchCatalog(typedName, { near: phone, limit: 4, minScore: 0.6 }).filter(
      (m) => !coords || distanceKm(coords, m.item) > 0.2,
    );
  }, [typedName, phone, coords]);

  const applyMatch = (lat: number, lon: number, label: string | null, cat?: { id: string; cc: string }) => {
    setCoords({ lat, lon, accuracy: null });
    if (label) setRegion((r) => r || label);
    setCatalogId(cat?.id ?? null);
    setCountry(cat?.cc || null);
    setGeocoded(null);
  };

  const geocode = async () => {
    if (!name.trim()) return;
    setGeocoding(true);
    try {
      const results = await Location.geocodeAsync(`${name.trim()}${region ? `, ${region}` : ''}`);
      const withLabels = await Promise.all(
        results.slice(0, 3).map(async (r) => {
          const pos = { lat: r.latitude, lon: r.longitude };
          return { ...pos, label: (await describePosition(pos)) ?? `${pos.lat.toFixed(3)}, ${pos.lon.toFixed(3)}` };
        }),
      );
      setGeocoded(withLabels);
    } catch {
      setGeocoded([]);
    } finally {
      setGeocoding(false);
    }
  };

  const pickOnMap = () => {
    setPickHandler(async (pos) => {
      setCoords({ ...pos, accuracy: null });
      setCatalogId(null);
      const label = await describePosition(pos);
      if (label) setRegion((r) => r || label);
    });
    router.push({ pathname: '/map-pick', params: coords ? { lat: String(coords.lat), lon: String(coords.lon) } : {} });
  };

  const applyPosition = async (pos: Position | null, manual: boolean) => {
    setLocating(false);
    if (!pos) {
      if (manual) Alert.alert(tr('Brak lokalizacji'), tr('Włącz lokalizację i pozwól aplikacji z niej korzystać.'));
      return;
    }
    setCoords(pos);
    const label = await describePosition(pos);
    if (label) setRegion((r) => r || label);
  };

  const locate = async () => {
    setLocating(true);
    await applyPosition(await getPosition({ fresh: true }), true);
  };

  useEffect(() => {
    if (!siteId) {
      // New site: most people add it on the boat, so grab the position right away.
      getPosition({ fresh: true }).then((pos) => applyPosition(pos, false));
      return;
    }
    getSite(siteId).then((s) => {
      if (!s) return;
      setName(s.name);
      setRegion(s.region ?? '');
      setNotes(s.notes ?? '');
      setCatalogId(s.catalogId);
      setCountry(s.country);
      setShare(s.share === 1);
      if (s.lat !== null && s.lon !== null) setCoords({ lat: s.lat, lon: s.lon, accuracy: null });
    });
  }, [siteId]);

  const save = async () => {
    if (!name.trim()) {
      Alert.alert(tr('Podaj nazwę miejsca'));
      return;
    }
    setSaving(true);
    const id = await saveSite({
      id: siteId,
      name: name.trim(),
      region: region.trim() || null,
      notes: notes.trim() || null,
      lat: coords?.lat ?? null,
      lon: coords?.lon ?? null,
      country,
      catalogId,
      share: catalogId ? undefined : share,
    });
    syncCommunity({ force: true });
    if (diveId) {
      await updateDive(diveId, { siteId: id });
      router.dismiss(2); // edit + picker, back to the dive
    } else {
      router.back();
    }
  };

  const remove = () =>
    Alert.alert(tr('Usunąć miejsce?'), tr('Nurkowania zostaną, tylko bez przypisanego miejsca.'), [
      { text: tr('Anuluj'), style: 'cancel' },
      {
        text: tr('Usuń'),
        style: 'destructive',
        onPress: async () => {
          await deleteSite(siteId!);
          syncCommunity({ force: true });
          router.back();
        },
      },
    ]);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: siteId ? tr('Edytuj miejsce') : tr('Nowe miejsce') }} />

      <Text style={styles.label}>{tr('Nazwa')}</Text>
      <TextInput
        style={styles.input}
        value={name}
        onChangeText={setName}
        placeholder={tr('np. Lankan Manta Point')}
        placeholderTextColor={colors.muted}
        autoFocus={!params.name}
      />

      <Text style={styles.label}>{tr('Region')}</Text>
      <TextInput
        style={styles.input}
        value={region}
        onChangeText={setRegion}
        placeholder={tr('np. North Malé Atoll, Malediwy')}
        placeholderTextColor={colors.muted}
      />

      <Text style={styles.label}>{tr('Położenie')}</Text>
      <Card style={styles.gps}>
        <Ionicons name={coords ? 'navigate' : 'navigate-outline'} size={20} color={coords ? colors.accent : colors.muted} />
        <Text style={styles.gpsText}>
          {locating
            ? tr('Ustalam położenie…')
            : coords
              ? `${coords.lat.toFixed(5)}, ${coords.lon.toFixed(5)}${coords.accuracy ? ` (±${Math.round(coords.accuracy)} m)` : ''}`
              : tr('Brak')}
        </Text>
      </Card>
      <View style={styles.row2}>
        <View style={{ flex: 1 }}>
          <Button title={tr('Tu jestem')} icon="locate" variant="secondary" onPress={locate} loading={locating} />
        </View>
        <View style={{ flex: 1 }}>
          <Button title={tr('Na mapie')} icon="map-outline" variant="secondary" onPress={pickOnMap} />
        </View>
      </View>

      {matches.length ? (
        <Card style={styles.suggest}>
          <Text style={styles.suggestTitle}>{tr('Znalezione w bazie miejsc świata')}</Text>
          {matches.map((m) => (
            <Pressable
              key={m.item.id}
              style={({ pressed }) => [styles.suggestRow, pressed && { opacity: 0.7 }]}
              onPress={() => applyMatch(m.item.lat, m.item.lon, m.item.country, { id: m.item.id, cc: m.item.cc })}
            >
              <Ionicons name="globe-outline" size={20} color={colors.accent} />
              <View style={{ flex: 1 }}>
                <Text style={styles.suggestName}>{m.item.name}</Text>
                <Text style={styles.suggestMeta}>
                  {[m.item.country, typeLabel(m.item.type), Number.isFinite(m.km) ? tr('{distance} stąd', { distance: formatDistance(m.km) }) : null].filter(Boolean).join(' · ')}
                </Text>
              </View>
              <Text style={styles.use}>{tr('Użyj')}</Text>
            </Pressable>
          ))}
        </Card>
      ) : null}

      {!coords && name.trim().length >= 3 ? (
        <Button title={tr('Szukaj nazwy w mapach')} icon="search" variant="secondary" onPress={geocode} loading={geocoding} />
      ) : null}
      {geocoded ? (
        <Card style={styles.suggest}>
          {geocoded.length === 0 ? <Text style={styles.suggestMeta}>{tr('Nic nie znaleziono (potrzebny internet).')}</Text> : null}
          {geocoded.map((g, i) => (
            <Pressable key={i} style={({ pressed }) => [styles.suggestRow, pressed && { opacity: 0.7 }]} onPress={() => applyMatch(g.lat, g.lon, g.label)}>
              <Ionicons name="pin-outline" size={20} color={colors.accent} />
              <View style={{ flex: 1 }}>
                <Text style={styles.suggestName}>{g.label}</Text>
                <Text style={styles.suggestMeta}>
                  {g.lat.toFixed(4)}, {g.lon.toFixed(4)}
                </Text>
              </View>
              <Text style={styles.use}>{tr('Użyj')}</Text>
            </Pressable>
          ))}
        </Card>
      ) : null}

      <Text style={styles.label}>{tr('Notatki')}</Text>
      <TextInput
        style={[styles.input, styles.notes]}
        value={notes}
        onChangeText={setNotes}
        placeholder={tr('Głębokość, prądy, co można zobaczyć…')}
        placeholderTextColor={colors.muted}
        multiline
      />

      {catalogId ? null : (
        <Card style={styles.shareCard}>
          <View style={styles.shareRow}>
            <Ionicons name="people" size={20} color={colors.dive} />
            <Text style={styles.shareTitle}>{tr('Pokaż wszystkim użytkownikom')}</Text>
            <Switch value={share} onValueChange={setShare} trackColor={{ true: colors.accent, false: colors.border }} />
          </View>
          <Text style={styles.suggestMeta}>
            {share
              ? (communityProblem({ name, lat: coords?.lat ?? null, lon: coords?.lon ?? null }) ??
                tr('Nazwa, region i GPS trafią do wspólnej bazy (po zalogowaniu Google). Notatki i nurkowania zostają tylko u Ciebie.'))
              : tr('Miejsce zostaje tylko w Twoim logbooku.')}
          </Text>
        </Card>
      )}

      <View style={styles.actions}>
        <Button title={tr('Zapisz')} icon="checkmark" onPress={save} loading={saving} />
        {siteId ? <Button title={tr('Usuń miejsce')} icon="trash-outline" variant="danger" onPress={remove} /> : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.l, gap: space.s, paddingBottom: 48 },
  label: { color: colors.muted, fontSize: 13, fontWeight: '700', marginTop: space.m },
  input: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    fontSize: 16,
    padding: space.m,
  },
  notes: { minHeight: 90, textAlignVertical: 'top' },
  gps: { flexDirection: 'row', alignItems: 'center', gap: space.s, paddingVertical: space.m },
  gpsText: { color: colors.text, fontSize: 15, flex: 1 },
  actions: { gap: space.m, marginTop: space.xl },
  row2: { flexDirection: 'row', gap: space.s },
  suggest: { gap: 4, marginTop: space.s },
  suggestTitle: { color: colors.text, fontSize: 14, fontWeight: '700', marginBottom: 4 },
  suggestRow: { flexDirection: 'row', alignItems: 'center', gap: space.m, paddingVertical: 6 },
  suggestName: { color: colors.text, fontSize: 15, fontWeight: '600' },
  suggestMeta: { color: colors.muted, fontSize: 12 },
  use: { color: colors.accent, fontWeight: '700' },
  shareCard: { gap: space.s, marginTop: space.m },
  shareRow: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  shareTitle: { color: colors.text, fontSize: 15, fontWeight: '600', flex: 1 },
});
