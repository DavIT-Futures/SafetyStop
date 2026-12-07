import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button, Card } from '@/components/ui';
import { deleteSite, getSite, saveSite, updateDive } from '@/db/database';
import { describePosition, getPosition, Position } from '@/location';
import { colors, space } from '@/theme';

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

  const applyPosition = async (pos: Position | null, manual: boolean) => {
    setLocating(false);
    if (!pos) {
      if (manual) Alert.alert('Brak lokalizacji', 'Włącz lokalizację i pozwól aplikacji z niej korzystać.');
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
      if (s.lat !== null && s.lon !== null) setCoords({ lat: s.lat, lon: s.lon, accuracy: null });
    });
  }, [siteId]);

  const save = async () => {
    if (!name.trim()) {
      Alert.alert('Podaj nazwę miejsca');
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
    });
    if (diveId) {
      await updateDive(diveId, { siteId: id });
      router.dismiss(2); // edit + picker, back to the dive
    } else {
      router.back();
    }
  };

  const remove = () =>
    Alert.alert('Usunąć miejsce?', 'Nurkowania zostaną, tylko bez przypisanego miejsca.', [
      { text: 'Anuluj', style: 'cancel' },
      {
        text: 'Usuń',
        style: 'destructive',
        onPress: async () => {
          await deleteSite(siteId!);
          router.back();
        },
      },
    ]);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: siteId ? 'Edytuj miejsce' : 'Nowe miejsce' }} />

      <Text style={styles.label}>Nazwa</Text>
      <TextInput
        style={styles.input}
        value={name}
        onChangeText={setName}
        placeholder="np. Lankan Manta Point"
        placeholderTextColor={colors.muted}
        autoFocus={!params.name}
      />

      <Text style={styles.label}>Region</Text>
      <TextInput
        style={styles.input}
        value={region}
        onChangeText={setRegion}
        placeholder="np. North Malé Atoll, Malediwy"
        placeholderTextColor={colors.muted}
      />

      <Text style={styles.label}>Położenie</Text>
      <Card style={styles.gps}>
        <Ionicons name={coords ? 'navigate' : 'navigate-outline'} size={20} color={coords ? colors.accent : colors.muted} />
        <Text style={styles.gpsText}>
          {locating
            ? 'Ustalam położenie…'
            : coords
              ? `${coords.lat.toFixed(5)}, ${coords.lon.toFixed(5)}${coords.accuracy ? ` (±${Math.round(coords.accuracy)} m)` : ''}`
              : 'Brak'}
        </Text>
      </Card>
      <Button title="Użyj obecnej lokalizacji" icon="locate" variant="secondary" onPress={locate} loading={locating} />

      <Text style={styles.label}>Notatki</Text>
      <TextInput
        style={[styles.input, styles.notes]}
        value={notes}
        onChangeText={setNotes}
        placeholder="Głębokość, prądy, co można zobaczyć…"
        placeholderTextColor={colors.muted}
        multiline
      />

      <View style={styles.actions}>
        <Button title="Zapisz" icon="checkmark" onPress={save} loading={saving} />
        {siteId ? <Button title="Usuń miejsce" icon="trash-outline" variant="danger" onPress={remove} /> : null}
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
});
