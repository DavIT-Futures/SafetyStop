import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { FilterOption } from '@/dive/filters';
import { colors, space } from '@/theme';

import { plural, tr } from '@/i18n';

export { countOptions } from '@/dive/filters';

export type FilterDef = {
  key: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  options: FilterOption[];
  /** Count shown next to „Wszystkie”. */
  total: number;
};

/** Chips that open a list of values with counts (Logbook, Miejsca). value[key] = chosen option key. */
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
  /** More chips after the filters (e.g. „bez GPS”). */
  children?: React.ReactNode;
}) {
  const [picking, setPicking] = useState<FilterDef | null>(null);
  // A filter makes sense only with at least two values (or when it is already set).
  const usable = filters.filter((f) => f.options.length > 1 || value[f.key]);
  const active = filters.some((f) => value[f.key]);
  return (
    <View style={styles.wrap}>
    {usable.length || children ? (
    <View style={styles.chips}>
      {usable.map((f) => {
        const on = value[f.key];
        const label = on ? (f.options.find((o) => o.key === on)?.label ?? on) : f.label;
        return (
          <Pressable key={f.key} onPress={() => setPicking(f)} style={[styles.chip, on && styles.chipOn]} hitSlop={6}>
            <Ionicons name={f.icon} size={13} color={on ? colors.onAccent : colors.accent} />
            <Text style={[styles.chipText, on && styles.chipTextOn]} numberOfLines={1}>{label}</Text>
            <Ionicons name="chevron-down" size={12} color={on ? colors.onAccent : colors.muted} />
          </Pressable>
        );
      })}
      {active ? (
        <Pressable onPress={() => onChange({})} style={styles.chip} hitSlop={6}>
          <Ionicons name="close" size={13} color={colors.muted} />
          <Text style={styles.chipText}>{tr('Wyczyść')}</Text>
        </Pressable>
      ) : null}
      {children}
    </View>
    ) : null}
    <Text style={styles.count}>{tr('Pokazano {shown} z {total} {noun}', { shown, total, noun: plural(total, ...noun) })}</Text>
      <Modal visible={picking !== null} transparent animationType="fade" onRequestClose={() => setPicking(null)}>
        <Pressable style={styles.backdrop} onPress={() => setPicking(null)}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            <Text style={styles.sheetTitle}>{picking?.label ?? ''}</Text>
            <ScrollView style={{ maxHeight: 420 }}>
              {picking
                ? [{ key: '', label: tr('Wszystkie'), count: picking.total }, ...picking.options].map((o) => {
                    const selected = (value[picking.key] ?? '') === o.key;
                    return (
                      <Pressable
                        key={o.key || 'all'}
                        style={({ pressed }) => [styles.option, pressed && { opacity: 0.7 }]}
                        onPress={() => {
                          onChange({ ...value, [picking.key]: o.key || undefined });
                          setPicking(null);
                        }}
                      >
                        <Text style={[styles.optionText, selected && { color: colors.accent }]} numberOfLines={1}>{o.label}</Text>
                        <Text style={styles.optionCount}>{o.count}</Text>
                        {selected ? <Ionicons name="checkmark" size={18} color={colors.accent} /> : null}
                      </Pressable>
                    );
                  })
                : null}
            </ScrollView>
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
  chips: { flexDirection: 'row', gap: space.s, flexWrap: 'wrap' },
  count: { color: colors.muted, fontSize: 12 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', padding: space.l },
  sheet: { backgroundColor: colors.surface, borderRadius: 16, padding: space.l, gap: space.s },
  sheetTitle: { color: colors.text, fontSize: 18, fontWeight: '700', marginBottom: space.s },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingVertical: space.m,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  optionText: { color: colors.text, fontSize: 16, flex: 1 },
  optionCount: { color: colors.muted, fontSize: 14 },
});
