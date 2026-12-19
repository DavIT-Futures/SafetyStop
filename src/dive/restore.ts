import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { Alert } from 'react-native';

import { getTrashProfile, listProfiles, restoreDive, TRASH_KEEP_DAYS, trashDive } from '@/db/database';
import { duplicatesOf, metaMatch } from '@/dive/duplicates';
import { formatDate, formatMinutes, formatTime } from '@/dive/summary';

import { tr } from '@/i18n';

/** Asks, then moves a dive to the trash (backup first, see trashDive). */
export function confirmTrash(id: number, onDone?: () => void): void {
  Alert.alert(tr('Przenieść do kosza?'), tr('Nurkowanie zniknie z logbooka, statystyk i map. Przez {days} dni przywrócisz je w Więcej → Kosz, potem zostanie usunięte na zawsze.', { days: TRASH_KEEP_DAYS }), [
    { text: tr('Anuluj'), style: 'cancel' },
    {
      text: tr('Do kosza'),
      style: 'destructive',
      onPress: async () => {
        await trashDive(id);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        onDone?.();
      },
    },
  ]);
}

/**
 * Restores a dive from the trash. If the logbook already has a dive with the
 * same profile (e.g. downloaded again or imported meanwhile), asks first.
 */
export async function confirmRestore(id: number, onDone?: () => void): Promise<void> {
  const dive = await getTrashProfile(id);
  const logbook = dive ? await listProfiles((ds) => new Set(ds.filter((d) => metaMatch(dive, d)).map((d) => d.id))) : [];
  const restore = async () => {
    await restoreDive(id);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    onDone?.();
  };
  const twin = dive ? duplicatesOf(dive, logbook)[0] : undefined;
  if (!twin) {
    await restore();
    return;
  }
  const other = twin.a.id === id ? twin.b : twin.a;
  Alert.alert(
    tr('To może być duplikat'),
    tr('W logbooku jest już bardzo podobne nurkowanie: {date} {time}, {depth} m, {min} min{device}. Zgodność profilu {score}%. Przywrócić mimo to?', {
      date: formatDate(other.datetime),
      time: formatTime(other.datetime),
      depth: other.maxDepth?.toFixed(1) ?? '–',
      min: formatMinutes(other.durationSec),
      device: other.device ? ` (${other.device})` : '',
      score: twin.score,
    }),
    [
      { text: tr('Anuluj'), style: 'cancel' },
      { text: tr('Pokaż tamto'), onPress: () => router.push({ pathname: '/dive/[id]', params: { id: String(other.id) } }) },
      { text: tr('Przywróć mimo to'), onPress: () => void restore() },
    ],
  );
}
