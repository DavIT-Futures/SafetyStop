import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { HelpIcon } from '@/components/HelpIcon';
import { Button, Card } from '@/components/ui';
import { applyClockOffset, chooseDiveTime, DiveDetail, listClockDives } from '@/db/database';
import { useQuery } from '@/db/store';
import { formatDate, formatTime } from '@/dive/summary';
import { formatOffset } from '@/import/divecloud';
import { tripDiveIds } from '@/import/apply';
import { colors, space } from '@/theme';

import { tr } from '@/i18n';

const diffMin = (a: string, b: string) => Math.round((Date.parse(a.slice(0, 19) + 'Z') - Date.parse(b.slice(0, 19) + 'Z')) / 60000);
const shift = (w: string, min: number) => new Date(Date.parse(w.slice(0, 19) + 'Z') + min * 60000).toISOString().slice(0, 19);
const SOURCE: Record<string, string> = { diverlog: 'DiverLog+', offset: tr('różnica zegara'), manual: tr('poprawione ręcznie') };

/**
 * The dive's time: computer clock vs phone. When they differ and nothing is
 * decided yet, a warning asks which one is right (the phone's is shown by
 * default). A wrong computer clock can be corrected for the whole trip.
 */
export function DiveTimeCard({ dive }: { dive: DiveDetail }) {
  const clock = useQuery(listClockDives);
  const [fixing, setFixing] = useState(false);
  const [offset, setOffset] = useState(0);
  const watch = dive.watchDatetime ?? dive.datetime;
  if (!watch) return null;

  const phone = dive.phoneDatetime;
  const diff = phone ? diffMin(phone, watch) : 0;
  const conflict = !!phone && Math.abs(diff) > 2 && !dive.timeChoice;
  const trip = clock.data ? tripDiveIds(clock.data, dive.id) : [];
  const tripOpen = (clock.data ?? []).filter((d) => trip.includes(d.id) && d.id !== dive.id && !d.choice && !d.trashed).length;
  const done = () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

  const choose = async (choice: 'watch' | 'phone') => {
    await chooseDiveTime(dive.id, choice);
    done();
  };
  const applyTrip = async (min: number) => {
    const n = await applyClockOffset(trip, min, 'offset');
    await chooseDiveTime(dive.id, 'phone');
    done();
    Alert.alert(tr('Gotowe'), tr('Czas poprawiony o {offset} dla {n} nurk. z tego wyjazdu.', { offset: formatOffset(min), n }));
  };
  const applyManual = async (scope: 'one' | 'trip') => {
    const n = await applyClockOffset(scope === 'one' ? [dive.id] : trip, offset, 'manual', true);
    done();
    setFixing(false);
    setOffset(0);
    if (scope === 'trip') Alert.alert(tr('Gotowe'), tr('Czas poprawiony o {offset} dla {n} nurk.', { offset: formatOffset(offset), n }));
  };

  if (conflict) {
    return (
      <Card style={styles.warn}>
        <View style={styles.row}>
          <Ionicons name="warning" size={18} color={colors.warning} />
          <Text style={styles.warnTitle}>{tr('Dwie różne godziny ({offset})', { offset: formatOffset(diff) })}</Text>
          <HelpIcon topic="time" />
        </View>
        <Text style={styles.hint}>{tr('Która jest prawdziwa? Do czasu wyboru pokazuję godzinę z telefonu.')}</Text>
        <Choice icon="phone-portrait-outline" label={tr('Telefon · {v}', { v: SOURCE[dive.phoneTimeSource ?? ''] ?? 'telefon' })} time={phone!} onPress={() => choose('phone')} />
        <Choice icon="watch-outline" label={tr('Zegarek (komputer)')} time={watch} onPress={() => choose('watch')} />
        {tripOpen > 0 ? (
          <Button
            title={tr('Telefon dla całego wyjazdu ({v} nurk., {offset})', { v: tripOpen + 1, offset: formatOffset(diff) })}
            icon="checkmark-done"
            variant="secondary"
            onPress={() => applyTrip(diff)}
          />
        ) : null}
      </Card>
    );
  }

  const shown = dive.datetime ?? watch;
  const usesPhone = !!phone && Math.abs(diffMin(shown, watch)) > 2;
  return (
    <View>
      <Pressable onPress={() => setFixing(!fixing)} style={styles.row} hitSlop={6}>
        <Text style={styles.date}>
          {formatDate(shown)}, {formatTime(shown)}
        </Text>
        <Ionicons name="create-outline" size={16} color={colors.muted} />
      </Pressable>
      {usesPhone ? (
        <Text style={styles.hint}>{tr('Czas z telefonu (')}{SOURCE[dive.phoneTimeSource ?? ''] ?? 'telefon'}{tr('). Zegarek:')}{' '}{formatTime(watch)}, {formatOffset(-diffMin(shown, watch))}.
        </Text>
      ) : null}
      {fixing ? (
        <Card style={{ gap: space.s, marginTop: space.s }}>
          <View style={styles.row}>
            <Text style={[styles.label, { flex: 1 }]}>{tr('Popraw godzinę (zły zegar w komputerze)')}</Text>
            <HelpIcon topic="time" />
          </View>
          <View style={styles.steps}>
            {[-60, -15, 15, 60].map((m) => (
              <Pressable key={m} onPress={() => setOffset(offset + m)} style={styles.step}>
                <Text style={styles.stepText}>{formatOffset(m)}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.preview}>
            {formatDate(shift(shown, offset))}, {formatTime(shift(shown, offset))}
            <Text style={styles.hint}>{tr('({offset} względem zegarka)', { offset: formatOffset(diffMin(shift(shown, offset), watch)) })}</Text>
          </Text>
          {usesPhone ? (
            <Pressable onPress={() => choose('watch').then(() => setFixing(false))}>
              <Text style={styles.link}>{tr('Wróć do godziny z zegarka')}</Text>
            </Pressable>
          ) : null}
          <View style={styles.buttons}>
            <Button title={tr('To nurkowanie')} variant="secondary" onPress={() => applyManual('one')} disabled={!offset} />
            {trip.length > 1 ? <Button title={tr('Cały wyjazd ({length})', { length: trip.length })} onPress={() => applyManual('trip')} disabled={!offset} /> : null}
          </View>
        </Card>
      ) : null}
    </View>
  );
}

function Choice({ icon, label, time, onPress }: { icon: 'phone-portrait-outline' | 'watch-outline'; label: string; time: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.choice, pressed && { opacity: 0.7 }]}>
      <Ionicons name={icon} size={20} color={colors.text} />
      <View style={{ flex: 1 }}>
        <Text style={styles.choiceTime}>
          {formatDate(time)}, {formatTime(time)}
        </Text>
        <Text style={styles.hint}>{label}</Text>
      </View>
      <Text style={styles.link}>{tr('To ta')}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  warn: { borderColor: colors.warning, gap: space.s },
  warnTitle: { flex: 1, color: colors.warning, fontSize: 15, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  date: { color: colors.text, fontSize: 18, fontWeight: '600' },
  hint: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  label: { color: colors.text, fontSize: 14, fontWeight: '600' },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    backgroundColor: colors.background,
    borderRadius: 10,
    padding: space.m,
  },
  choiceTime: { color: colors.text, fontSize: 16, fontWeight: '700' },
  link: { color: colors.accent, fontSize: 14, fontWeight: '700' },
  steps: { flexDirection: 'row', gap: space.s },
  step: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: colors.border },
  stepText: { color: colors.text, fontSize: 14, fontWeight: '600' },
  preview: { color: colors.accent, fontSize: 16, fontWeight: '700' },
  buttons: { flexDirection: 'row', gap: space.s },
});
