import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { recentDives } from '@/db/database';
import { useQuery } from '@/db/store';
import { computeNoFly, formatCountdown } from '@/dive/noFly';
import { colors, space } from '@/theme';

import { Card } from './ui';

import { lang, tr } from '@/i18n';

const DAYS = lang === 'en' ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] : ['nd', 'pn', 'wt', 'śr', 'cz', 'pt', 'sb'];

/** "Don't fly before …" countdown after recent dives (DAN guidelines). */
export function NoFlyCard() {
  const dives = useQuery(recentDives);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60 * 1000);
    return () => clearInterval(t);
  }, []);

  const noFly = dives.data ? computeNoFly(dives.data, now) : null;
  if (!noFly) return null;

  const until = new Date(noFly.until);
  const when = `${DAYS[until.getDay()]} ${until.getDate()}.${String(until.getMonth() + 1).padStart(2, '0')}, ${String(until.getHours()).padStart(2, '0')}:${String(until.getMinutes()).padStart(2, '0')}`;

  return (
    <Card style={styles.card}>
      <View style={styles.row}>
        <Ionicons name="airplane" size={22} color={colors.warning} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{tr('Nie leć przed: {when}', { when })}</Text>
          <Text style={styles.text}>{tr('jeszcze {countdown} · {hours} h po ostatnim nurkowaniu ({reason})', { countdown: formatCountdown(noFly.until - now), hours: noFly.hours, reason: noFly.reason })}</Text>
        </View>
      </View>
      <Text style={styles.hint}>{tr('Minimalne przerwy wg DAN. Ważniejszy jest czas no-fly pokazany przez komputer nurkowy.')}</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { borderColor: colors.warning },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  title: { color: colors.text, fontSize: 16, fontWeight: '700' },
  text: { color: colors.muted, fontSize: 13, marginTop: 2 },
  hint: { color: colors.muted, fontSize: 11, marginTop: space.s },
});
