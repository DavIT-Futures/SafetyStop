import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { listSharedSites, setSharedSites, SharedSite } from '@/cloud/groups';
import { Button } from '@/components/ui';
import { normalizeName } from '@/data/catalog';
import { listSites } from '@/db/database';
import { useQuery } from '@/db/store';
import { tr } from '@/i18n';
import { colors, radius, space } from '@/theme';

/** Choose which of my sites a group sees. Saving shares, updates and removes to match. */
export default function GroupShareScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const sites = useQuery(listSites);
  const [previous, setPrevious] = useState<SharedSite[] | null>(null);
  const [chosen, setChosen] = useState<Set<number>>(new Set());
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!id) return;
    listSharedSites(id)
      .then((list) => {
        setPrevious(list);
        const ids = list.filter((s) => s.isMine && s.localId?.startsWith('site:')).map((s) => Number(s.localId!.slice(5)));
        setChosen(new Set(ids));
      })
      .catch((e: Error) => {
        Alert.alert(tr('Nie udało się'), e.message);
        router.back();
      });
  }, [id]);

  const all = useMemo(() => sites.data ?? [], [sites.data]);
  const shown = useMemo(() => {
    const q = normalizeName(query.trim());
    return q ? all.filter((s) => normalizeName(`${s.name} ${s.region ?? ''}`).includes(q)) : all;
  }, [all, query]);
  const withGps = all.filter((s) => s.lat !== null);

  const toggle = (siteId: number) => {
    Haptics.selectionAsync().catch(() => {});
    setChosen((prev) => {
      const next = new Set(prev);
      if (next.has(siteId)) next.delete(siteId);
      else next.add(siteId);
      return next;
    });
  };

  const save = async () => {
    if (!id || !previous) return;
    setSaving(true);
    try {
      const r = await setSharedSites(id, all.filter((s) => chosen.has(s.id)), previous);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      router.back();
      if (r.removed) Alert.alert(tr('Zapisano'), tr('Udostępnione: {shared} · usunięte z grupy: {removed}', { shared: r.shared, removed: r.removed }));
    } catch (e) {
      Alert.alert(tr('Nie udało się'), (e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  if (previous === null || sites.loading) {
    return (
      <View style={[styles.screen, { alignItems: 'center', justifyContent: 'center' }]}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <View style={styles.top}>
        <Text style={styles.hint}>{tr('Grupa zobaczy nazwę, region, GPS i notatki zaznaczonych miejsc. Zmiany w miejscu wyślesz, zapisując tu ponownie.')}</Text>
        <View style={styles.quick}>
          <Pressable onPress={() => setChosen(new Set(withGps.map((s) => s.id)))} style={styles.chip}>
            <Ionicons name="location" size={14} color={colors.accent} />
            <Text style={styles.chipText}>{tr('Wszystkie z GPS ({n})', { n: withGps.length })}</Text>
          </Pressable>
          <Pressable onPress={() => setChosen(new Set(all.map((s) => s.id)))} style={styles.chip}>
            <Text style={styles.chipText}>{tr('Wszystkie ({n})', { n: all.length })}</Text>
          </Pressable>
          <Pressable onPress={() => setChosen(new Set())} style={styles.chip}>
            <Text style={styles.chipText}>{tr('Żadne')}</Text>
          </Pressable>
        </View>
        <View style={styles.searchBox}>
          <Ionicons name="search" size={18} color={colors.muted} />
          <TextInput value={query} onChangeText={setQuery} placeholder={tr('Szukaj w moich miejscach…')} placeholderTextColor={colors.muted} style={styles.search} autoCorrect={false} />
        </View>
      </View>
      <FlatList
        data={shown}
        keyExtractor={(s) => String(s.id)}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => {
          const on = chosen.has(item.id);
          return (
            <Pressable onPress={() => toggle(item.id)} style={({ pressed }) => [styles.row, on && styles.rowOn, pressed && { opacity: 0.7 }]}>
              <Ionicons name={on ? 'checkbox' : 'square-outline'} size={24} color={on ? colors.accent : colors.muted} />
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{item.name}</Text>
                <Text style={styles.meta} numberOfLines={1}>
                  {[item.region, item.lat === null ? tr('bez GPS') : null, tr('{n} nurk.', { n: item.diveCount })].filter(Boolean).join(' · ')}
                </Text>
              </View>
              {item.lat !== null ? <Ionicons name="location" size={18} color={colors.accent} /> : null}
            </Pressable>
          );
        }}
      />
      <View style={[styles.bottom, { paddingBottom: space.l + insets.bottom }]}>
        <Button title={tr('Zapisz udostępnianie ({n})', { n: chosen.size })} icon="checkmark" onPress={save} loading={saving} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  top: { padding: space.l, paddingBottom: space.s, gap: space.s },
  hint: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  quick: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipText: { color: colors.text, fontSize: 13, fontWeight: '600' },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    paddingHorizontal: space.m,
    backgroundColor: colors.surface,
    borderRadius: radius.m,
    borderWidth: 1,
    borderColor: colors.border,
  },
  search: { flex: 1, color: colors.text, fontSize: 16, paddingVertical: 10 },
  list: { paddingHorizontal: space.l, paddingBottom: 100, gap: space.s },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    backgroundColor: colors.surface,
    borderRadius: radius.m,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.m,
  },
  rowOn: { borderColor: colors.accent },
  name: { color: colors.text, fontSize: 15, fontWeight: '600' },
  meta: { color: colors.muted, fontSize: 13, marginTop: 2 },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: space.l, backgroundColor: colors.background, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
