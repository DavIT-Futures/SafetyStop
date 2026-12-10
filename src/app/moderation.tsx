import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, StyleSheet, Text, View } from 'react-native';

import { listModeration, moderateCommunitySite, ModerationItem } from '@/cloud/community';
import { Button, Card, Empty } from '@/components/ui';
import { countryName } from '@/data/catalog';
import { formatDate } from '@/dive/summary';
import { colors, space } from '@/theme';

import { tr } from '@/i18n';

/** Moderator: reported and hidden community sites. */
export default function ModerationScreen() {
  const [items, setItems] = useState<ModerationItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    listModeration()
      .then((r) => {
        setItems(r);
        setError(null);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(load, [load]);

  const act = (item: ModerationItem, status: 'approved' | 'hidden' | 'removed') =>
    moderateCommunitySite(item.id, status)
      .then(load)
      .catch((e: Error) => Alert.alert(tr('Nie udało się'), e.message));

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={styles.content}
      data={items ?? []}
      keyExtractor={(i) => i.id}
      ListHeaderComponent={error ? <Text style={styles.error}>{error}</Text> : undefined}
      ListEmptyComponent={items ? <Empty icon="shield-checkmark-outline" title={tr('Nic do sprawdzenia')} text={tr('Brak zgłoszonych i ukrytych miejsc.')} /> : undefined}
      renderItem={({ item }) => (
        <Card style={styles.card}>
          <View style={styles.head}>
            <Ionicons name="people" size={20} color={colors.dive} />
            <Text style={styles.name}>{item.name}</Text>
            <Text style={[styles.status, item.status === 'hidden' && { color: colors.error }]}>
              {item.status === 'hidden' ? tr('ukryte') : item.status === 'approved' ? tr('zatwierdzone') : tr('widoczne')}
            </Text>
          </View>
          <Text style={styles.meta}>
            {[item.region ?? countryName(item.cc), `${item.lat.toFixed(4)}, ${item.lon.toFixed(4)}`, formatDate(item.createdAt)].filter(Boolean).join(' · ')}
          </Text>
          <Text style={styles.meta}>
            {tr('Zgłoszenia: {n}', { n: item.reports })}
            {item.reasons ? ` (${item.reasons})` : ''}
            {' · '}
            {tr('Autor: {name}, ukrytych: {hidden}', { name: item.ownerName ?? '?', hidden: item.ownerHidden })}
          </Text>
          <View style={styles.actions}>
            <View style={{ flex: 1 }}>
              <Button title={tr('Zatwierdź')} icon="checkmark" variant="secondary" onPress={() => act(item, 'approved')} />
            </View>
            {item.status !== 'hidden' ? (
              <View style={{ flex: 1 }}>
                <Button title={tr('Ukryj')} icon="eye-off-outline" variant="secondary" onPress={() => act(item, 'hidden')} />
              </View>
            ) : null}
            <View style={{ flex: 1 }}>
              <Button title={tr('Usuń')} icon="trash-outline" variant="danger" onPress={() => act(item, 'removed')} />
            </View>
          </View>
        </Card>
      )}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.l, gap: space.m, paddingBottom: 48 },
  card: { gap: 4 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  name: { color: colors.text, fontSize: 16, fontWeight: '700', flex: 1 },
  status: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  meta: { color: colors.muted, fontSize: 12 },
  error: { color: colors.error, marginBottom: space.m },
  actions: { flexDirection: 'row', gap: space.s, marginTop: space.s },
});
