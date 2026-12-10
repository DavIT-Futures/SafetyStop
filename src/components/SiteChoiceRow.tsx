import { Ionicons } from '@expo/vector-icons';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { reportCommunitySite } from '@/cloud/community';
import { countryName, sourceLabel, typeLabel } from '@/data/catalog';
import type { Choice } from '@/data/nearby';
import { formatDistance } from '@/location';
import { colors, space } from '@/theme';

import { tr } from '@/i18n';

/** Icons that tell apart my sites, the world catalog and sites added by other users. */
export const CHOICE_ICON = {
  mine: { name: 'location', color: colors.warning },
  catalog: { name: 'globe-outline', color: colors.info },
  community: { name: 'people', color: colors.dive },
  /** Found online (OpenStreetMap search), outside the dive-site databases. */
  web: { name: 'search-circle-outline', color: colors.temp },
} as const;

export function choiceMeta(c: Choice): string {
  const km = c.km !== null ? formatDistance(c.km) : null;
  if (c.kind === 'mine') return [tr('moje miejsce'), c.site.region, km].filter(Boolean).join(' · ');
  if (c.kind === 'catalog') {
    const e = c.entry;
    return [e.country ?? tr('baza OSM'), typeLabel(e.type), e.maxDepth ? tr('do {maxDepth} m', { maxDepth: e.maxDepth }) : null, sourceLabel(e), km].filter(Boolean).join(' · ');
  }
  return [tr('od użytkownika'), c.entry.region ?? countryName(c.entry.cc), km].filter(Boolean).join(' · ');
}

/** Asks why and reports a community site as junk. */
export function askReport(id: string, name: string, after?: () => void) {
  const send = (reason: string) =>
    reportCommunitySite(id, reason)
      .then(() => {
        Alert.alert(tr('Dziękujemy'), tr('Miejsce zniknęło z Twojej listy. Po zgłoszeniach od 3 osób zostanie ukryte dla wszystkich.'));
        after?.();
      })
      .catch((e: Error) => Alert.alert(tr('Nie udało się zgłosić'), e.message));
  Alert.alert(
    tr('Zgłosić „{name}”?', { name }),
    tr('Miejsca od użytkowników nie są sprawdzane z góry. Zgłoś, jeśli to śmieci albo coś jest nie tak.'),
    [
      { text: tr('Anuluj'), style: 'cancel' },
      { text: tr('Złe położenie'), onPress: () => send('position') },
      { text: tr('Śmieci / spam'), style: 'destructive', onPress: () => send('spam') },
    ],
    { cancelable: true },
  );
}

/** One place to choose; a site from another user can be reported with a long press. */
export function SiteChoiceRow({ choice, onPress, selected, style }: { choice: Choice; onPress: () => void; selected?: boolean; style?: object }) {
  const icon = CHOICE_ICON[choice.kind];
  const name = choice.kind === 'mine' ? choice.site.name : choice.entry.name;
  return (
    <Pressable
      style={({ pressed }) => [styles.row, style, pressed && { opacity: 0.7 }]}
      onPress={onPress}
      onLongPress={choice.kind === 'community' ? () => askReport(choice.entry.id, choice.entry.name) : undefined}
    >
      <Ionicons name={selected ? 'checkmark-circle' : icon.name} size={22} color={selected ? colors.accent : icon.color} />
      <View style={{ flex: 1 }}>
        <Text style={styles.name}>{name}</Text>
        <Text style={styles.meta}>{choiceMeta(choice)}</Text>
      </View>
      {choice.kind === 'mine' ? null : <Ionicons name="add-circle-outline" size={22} color={colors.accent} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m, paddingVertical: space.s },
  name: { color: colors.text, fontSize: 15, fontWeight: '600' },
  meta: { color: colors.muted, fontSize: 12, marginTop: 2 },
});
