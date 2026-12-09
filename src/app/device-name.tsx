import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { Button } from '@/components/ui';
import { deviceLabel, listDevices, renameDevice } from '@/db/database';
import { useQuery } from '@/db/store';
import { colors, space } from '@/theme';

import { tr } from '@/i18n';

const SUGGESTIONS = [tr('Mój zegarek'), tr('Zegarek żony'), tr('Zapasowy'), tr('Wypożyczony')];

/** Gives a dive computer the user's own name. */
export default function DeviceNameScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const devices = useQuery(listDevices);
  const device = devices.data?.find((d) => d.id === Number(id));
  const [name, setName] = useState<string | null>(null);
  const value = name ?? device?.name ?? '';

  if (!device) return <View style={styles.screen} />;
  const save = async (v: string | null) => {
    await renameDevice(device.id, v);
    router.back();
  };

  return (
    <View style={styles.screen}>
      <Text style={styles.label}>{tr('Nazwa komputera')}</Text>
      <TextInput
        value={value}
        onChangeText={setName}
        placeholder={deviceLabel({ model: device.model, serial: device.serial })}
        placeholderTextColor={colors.muted}
        style={styles.input}
        autoFocus
        maxLength={40}
        returnKeyType="done"
        onSubmitEditing={() => save(value)}
      />
      <View style={styles.chips}>
        {SUGGESTIONS.map((s) => (
          <Text key={s} style={styles.chip} onPress={() => setName(s)}>
            {s}
          </Text>
        ))}
      </View>
      <Text style={styles.hint}>
        {device.model}{' '}{tr('· nr')}{' '}{device.serial ?? '–'} · {device.imported ? tr('z plików DiverLog+') : tr('Bluetooth {bleName}', { bleName: device.bleName })}
      </Text>
      <Button title={tr('Zapisz')} icon="checkmark" onPress={() => save(value)} />
      {device.name ? <Button title={tr('Przywróć nazwę modelu')} variant="secondary" onPress={() => save(null)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background, padding: space.l, gap: space.m },
  label: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  input: {
    color: colors.text,
    fontSize: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: space.m,
    paddingVertical: 12,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  chip: {
    color: colors.text,
    fontSize: 13,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
    overflow: 'hidden',
  },
  hint: { color: colors.muted, fontSize: 12 },
});
