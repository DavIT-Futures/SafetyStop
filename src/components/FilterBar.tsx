import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui';
import type { FilterOption } from '@/dive/filters';
import { colors, space } from '@/theme';

import { plural, tr } from '@/i18n';

export { countOptions } from '@/dive/filters';

/** Logbook filters that can be set from other screens (Start, Mój świat, statistics). */
export const DIVE_FILTER_KEYS = ['country', 'year', 'month', 'period', 'site', 'device', 'mark'] as const;
/** Country filter value for dives whose country is not known („Inne”). */
export const NO_COUNTRY = '-';
export type DiveFilter = Partial<Record<(typeof DIVE_FILTER_KEYS)[number], string>>;

/** Opens the Logbook with exactly these filters (others cleared); the user sees them in the filter bar and can clear them. */
export function openLogbook(filter: DiveFilter) {
  const params: Record<string, string> = { t: String(Date.now()) };
  for (const k of DIVE_FILTER_KEYS) params[k] = filter[k] ?? '';
  router.navigate({ pathname: '/logbook', params });
}

export type FilterDef = {
  key: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  options: (FilterOption & { icon?: keyof typeof Ionicons.glyphMap; color?: string })[];
  /** Count shown next to „Wszystkie”. */
  total: number;
  /** Show the section even with a single value (e.g. „Ulubione” before anything is marked). */
  always?: boolean;
};

/**
 * One filter icon (with the number of active filters) that opens a window with
 * all filters of the list (Logbook, Miejsca), plus the „Pokazano X z Y” counter.
 * value[key] = chosen option key.
 */
export function FilterBar({
  filters,
  value,
  onChange,
  shown,
  total,
  noun,
  children,
}: {
  filters: FilterDef[];
  value: Record<string, string | undefined>;
  onChange: (v: Record<string, string | undefined>) => void;
  /** How many items are on the list now, out of total („Pokazano 12 z 340 nurkowań”). */
  shown: number;
  total: number;
  /** Genitive forms after „z N”: 1, 2–4, 5+ (e.g. nurkowania, nurkowań, nurkowań). */
  noun: [string, string, string];
  /** More actions after the counter (e.g. „Uzupełnij GPS”). */
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  // A filter makes sense only with at least two values (or when it is already set).
  const usable = filters.filter((f) => f.options.length > 1 || (f.always && f.options.length) || value[f.key]);
  const activeLabels = filters
    .filter((f) => value[f.key])
    .map((f) => f.options.find((o) => o.key === value[f.key])?.label ?? value[f.key] ?? '');
  const active = activeLabels.length;
  return (
    <View style={styles.wrap}>
      <View style={styles.bar}>
        {usable.length ? (
          <Pressable
            onPress={() => setOpen(true)}
            style={({ pressed }) => [styles.button, active > 0 && styles.buttonOn, pressed && { opacity: 0.7 }]}
            hitSlop={6}
            accessibilityLabel={tr('Filtry')}
          >
            <Ionicons name={active ? 'funnel' : 'funnel-outline'} size={16} color={active ? colors.onAccent : colors.accent} />
            {active ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{active}</Text>
              </View>
            ) : null}
          </Pressable>
        ) : null}
        <Text style={styles.count} numberOfLines={2}>
          {tr('Pokazano {shown} z {total} {noun}', { shown, total, noun: plural(total, ...noun) })}
          {active ? ` · ${activeLabels.join(', ')}` : ''}
        </Text>
        {active ? (
          <Pressable onPress={() => onChange({})} hitSlop={10} accessibilityLabel={tr('Wyczyść')}>
            <Ionicons name="close-circle" size={18} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>
      {children ? <View style={styles.extra}>{children}</View> : null}
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            <View style={styles.sheetHead}>
              <Ionicons name="funnel-outline" size={20} color={colors.accent} />
              <Text style={styles.sheetTitle}>{tr('Filtry')}</Text>
              <Pressable onPress={() => setOpen(false)} hitSlop={10}>
                <Ionicons name="close" size={22} color={colors.muted} />
              </Pressable>
            </View>
            <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ gap: space.m }}>
              {usable.map((f) => (
                <View key={f.key} style={{ gap: space.s }}>
                  <View style={styles.sectionHead}>
                    <Ionicons name={f.icon} size={14} color={colors.muted} />
                    <Text style={styles.sectionTitle}>{f.label}</Text>
                  </View>
                  <View style={styles.chips}>
                    {[{ key: '', label: tr('Wszystkie'), count: f.total } as FilterDef['options'][number], ...f.options].map((o) => {
                      const selected = (value[f.key] ?? '') === o.key;
                      return (
                        <Pressable
                          key={o.key || 'all'}
                          onPress={() => onChange({ ...value, [f.key]: o.key || undefined })}
                          style={[styles.chip, selected && styles.chipOn]}
                          hitSlop={4}
                        >
                          {o.icon ? <Ionicons name={o.icon} size={13} color={selected ? colors.onAccent : (o.color ?? colors.accent)} /> : null}
                          <Text style={[styles.chipText, selected && styles.chipTextOn]} numberOfLines={1}>{o.label}</Text>
                          <Text style={[styles.chipCount, selected && styles.chipTextOn]}>{o.count}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ))}
            </ScrollView>
            <View style={styles.actions}>
              {active ? (
                <View style={{ flex: 1 }}>
                  <Button title={tr('Wyczyść')} icon="close" variant="secondary" onPress={() => onChange({})} />
                </View>
              ) : null}
              <View style={{ flex: 1 }}>
                <Button title={tr('Pokaż {shown}', { shown })} icon="checkmark" onPress={() => setOpen(false)} />
              </View>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

export const chipStyles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { color: colors.text, fontSize: 12, fontWeight: '600' },
  chipTextOn: { color: colors.onAccent },
});

const styles = StyleSheet.create({
  ...chipStyles,
  wrap: { gap: space.s },
  bar: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  extra: { flexDirection: 'row', gap: space.s, flexWrap: 'wrap' },
  button: {
    width: 36,
    height: 32,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  badge: {
    position: 'absolute',
    top: -6,
    right: -6,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    paddingHorizontal: 3,
    backgroundColor: colors.error,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
  count: { color: colors.muted, fontSize: 12, flex: 1 },
  chips: { flexDirection: 'row', gap: space.s, flexWrap: 'wrap' },
  chipCount: { color: colors.muted, fontSize: 11 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', padding: space.l },
  sheet: { backgroundColor: colors.surface, borderRadius: 16, padding: space.l, gap: space.m },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  sheetTitle: { color: colors.text, fontSize: 18, fontWeight: '700', flex: 1 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sectionTitle: { color: colors.muted, fontSize: 13, fontWeight: '700', textTransform: 'uppercase' },
  actions: { flexDirection: 'row', gap: space.s },
});
