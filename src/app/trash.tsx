import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Card, Empty } from '@/components/ui';
import { deleteDiveForever, listTrash, TRASH_KEEP_DAYS, TrashDive } from '@/db/database';
import { useQuery } from '@/db/store';
import { confirmRestore } from '@/dive/restore';
import { formatDate, formatMinutes, formatTime } from '@/dive/summary';
import { colors, space } from '@/theme';

import { plural, tr } from '@/i18n';

/** Deleted dives: kept for a year, can be restored or deleted for good. */
export default function TrashScreen() {
  const { data } = useQuery(listTrash);

  const forever = (d: TrashDive) =>
    Alert.alert(tr('Usunąć na zawsze?'), tr('Nurkowanie zniknie z telefonu. Kopia logbooka zostanie zrobiona przed usunięciem. Przy pełnym ponownym zgraniu może wrócić z komputera.'), [
      { text: tr('Anuluj'), style: 'cancel' },
      { text: tr('Usuń na zawsze'), style: 'destructive', onPress: () => void deleteDiveForever(d.id) },
    ]);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.lead}>
        {tr('Usunięte nurkowania czekają tu {days} dni, potem znikają na zawsze. Nie liczą się do statystyk, map ani PDF, a zgrywanie i import ich nie przywracają.', { days: TRASH_KEEP_DAYS })}
      </Text>
      {!data ? null : data.length === 0 ? (
        <Empty icon="trash-outline" title={tr('Kosz jest pusty')} text={tr('Nurkowanie usuniesz ikoną kosza na jego ekranie.')} />
      ) : (
        <>
          <Text style={styles.count}>{`${data.length} ${plural(data.length, 'nurkowanie', 'nurkowania', 'nurkowań')}`}</Text>
          {data.map((d) => (
            <Card key={d.id} style={styles.row} onPress={() => router.push({ pathname: '/dive/[id]', params: { id: String(d.id) } })}>
              <View style={{ flex: 1 }}>
                <Text style={styles.title} numberOfLines={1}>
                  {formatDate(d.datetime)} {formatTime(d.datetime)}
                  {d.siteName ? ` · ${d.siteName}` : ''}
                </Text>
                <Text style={styles.muted} numberOfLines={1}>
                  {d.maxDepth?.toFixed(1) ?? '–'} m · {formatMinutes(d.durationSec)} min{d.device ? ` · ${d.device}` : ''}
                </Text>
                <Text style={styles.muted}>{tr('Usunę na zawsze: {date}', { date: formatDate(d.purgeAt) })}</Text>
              </View>
              <View style={styles.actions}>
                <Pressable onPress={() => void confirmRestore(d.id)} hitSlop={8} accessibilityLabel={tr('Przywróć')}>
                  <Text style={styles.link}>{tr('Przywróć')}</Text>
                </Pressable>
                <Pressable onPress={() => forever(d)} hitSlop={8} accessibilityLabel={tr('Usuń na zawsze')}>
                  <Ionicons name="close-circle-outline" size={22} color={colors.muted} />
                </Pressable>
              </View>
            </Card>
          ))}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.l, gap: space.m, paddingBottom: 48 },
  lead: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  count: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  title: { color: colors.text, fontSize: 15, fontWeight: '600' },
  muted: { color: colors.muted, fontSize: 12 },
  link: { color: colors.accent, fontSize: 14, fontWeight: '700' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.l },
});
