import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { HelpIcon } from '@/components/HelpIcon';
import { recentDives } from '@/db/database';
import { useQuery } from '@/db/store';
import { computeNoFly, formatCountdown } from '@/dive/noFly';
import { colors, space } from '@/theme';

import { lang, tr } from '@/i18n';

const DAYS = lang === 'en' ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] : ['nd', 'pn', 'wt', 'śr', 'cz', 'pt', 'sb'];

/** "Don't fly before …" countdown after recent dives (DAN guidelines). */
export function NoFlyCard() {
  const dives = useQuery(recentDives);
  const [now, setNow] = useState(() => Date.now());
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60 * 1000);
    return () => clearInterval(t);
  }, []);

  const noFly = dives.data ? computeNoFly(dives.data, now) : null;
  if (!noFly) return null;

  const until = new Date(noFly.until);
  const when = `${DAYS[until.getDay()]} ${until.getDate()}.${String(until.getMonth() + 1).padStart(2, '0')}, ${String(until.getHours()).padStart(2, '0')}:${String(until.getMinutes()).padStart(2, '0')}`;

  return (
    <Pressable onPress={() => setOpen(!open)} style={({ pressed }) => [styles.pill, pressed && { opacity: 0.7 }]} accessibilityRole="button">
      <View style={styles.row}>
        <Ionicons name="airplane" size={15} color={colors.warning} />
        <Text style={styles.title} numberOfLines={1}>
          {tr('Nie leć przed: {when}', { when })}
          <Text style={styles.text}>{`  ·  ${formatCountdown(noFly.until - now)}`}</Text>
        </Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={14} color={colors.muted} />
      </View>
      {open ? (
        <>
          <Text style={styles.more}>{tr('{hours} h po ostatnim nurkowaniu ({reason})', { hours: noFly.hours, reason: noFly.reason })}</Text>
          <View style={styles.helpRow}>
            <Text style={[styles.hint, { flex: 1 }]}>{tr('Minimalne przerwy wg DAN. Ważniejszy jest czas no-fly pokazany przez komputer nurkowy.')}</Text>
            <HelpIcon topic="nofly" size={16} />
          </View>
        </>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    alignSelf: 'stretch',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.warning,
    backgroundColor: colors.surface,
    paddingHorizontal: space.m,
    paddingVertical: 6,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  title: { flex: 1, color: colors.text, fontSize: 13, fontWeight: '700' },
  text: { color: colors.muted, fontSize: 12, fontWeight: '500' },
  more: { color: colors.muted, fontSize: 12, marginTop: 4, paddingLeft: 23 },
  helpRow: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  hint: { color: colors.muted, fontSize: 11, marginTop: 2, paddingLeft: 23, paddingBottom: 2 },
});
