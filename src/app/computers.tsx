import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Badge, Card } from '@/components/ui';
import { normalizeName } from '@/data/catalog';
import { COMPUTER_COUNT, COMPUTERS, STATUS, SupportStatus } from '@/data/computers';
import { colors, space } from '@/theme';

import { tr } from '@/i18n';

const ORDER: SupportStatus[] = ['tested', 'expected', 'experimental', 'unsupported'];
const TONE: Record<SupportStatus, string> = {
  tested: colors.accent,
  expected: colors.info,
  experimental: colors.warning,
  unsupported: colors.error,
};

/** Every Bluetooth dive computer the app can talk to, with its support status. */
export default function ComputersScreen() {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<SupportStatus | null>(null);

  const vendors = useMemo(() => {
    const q = normalizeName(query.trim());
    if (!q) return COMPUTERS;
    return COMPUTERS.map((v) => ({
      vendor: v.vendor,
      models: normalizeName(v.vendor).includes(q) ? v.models : v.models.filter((m) => normalizeName(`${v.vendor} ${m.name}`).includes(q)),
    })).filter((v) => v.models.length);
  }, [query]);

  const counts = useMemo(() => {
    const c: Record<SupportStatus, number> = { tested: 0, expected: 0, experimental: 0, unsupported: 0 };
    for (const v of COMPUTERS) for (const m of v.models) c[m.status]++;
    return c;
  }, []);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.lead}>{tr('{COMPUTER_COUNT} komputerów nurkowych z Bluetooth od {length} producentów. Protokoły pochodzą z libdivecomputer (tej samej biblioteki, której używa Subsurface).', { COMPUTER_COUNT, length: COMPUTERS.length })}</Text>
      <View style={styles.legend}>
        {ORDER.map((s) => (
          <Pressable key={s} onPress={() => setOpen(open === s ? null : s)} style={styles.legendItem}>
            <Badge text={`${STATUS[s].label} · ${counts[s]}`} tone={STATUS[s].tone} />
          </Pressable>
        ))}
      </View>
      {open ? <Text style={styles.statusText}>{STATUS[open].text}</Text> : null}
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder={tr('Szukaj modelu: Perdix, Genius, G2…')}
        placeholderTextColor={colors.muted}
        style={styles.search}
        autoCorrect={false}
      />
      {vendors.map((v) => (
        <Card key={v.vendor} style={styles.card}>
          <Text style={styles.vendor}>
            {v.vendor} <Text style={styles.count}>{v.models.length}</Text>
          </Text>
          <View style={styles.models}>
            {v.models.map((m) => (
              <View key={m.name} style={[styles.model, { borderColor: TONE[m.status] }]}>
                <View style={[styles.dot, { backgroundColor: TONE[m.status] }]} />
                <Text style={styles.modelName}>{m.name}</Text>
              </View>
            ))}
          </View>
        </Card>
      ))}
      <Text style={styles.footer}>{tr('Masz komputer oznaczony jako eksperymentalny? Spróbuj zgrać nurkowania. Jeśli się nie uda, w Diagnostyce włącz szczegółowy log, spróbuj ponownie i udostępnij log: z niego da się dodać obsługę.')}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.l, paddingBottom: 48, gap: space.m },
  lead: { color: colors.text, fontSize: 14, lineHeight: 20 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  legendItem: {},
  statusText: { color: colors.muted, fontSize: 13 },
  search: {
    color: colors.text,
    fontSize: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: space.m,
    paddingVertical: 10,
  },
  card: { gap: space.s },
  vendor: { color: colors.text, fontSize: 16, fontWeight: '700' },
  count: { color: colors.muted, fontWeight: '400' },
  models: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  model: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  modelName: { color: colors.text, fontSize: 13 },
  footer: { color: colors.muted, fontSize: 12, lineHeight: 18 },
});
