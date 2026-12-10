import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps, ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';

import { colors, radius, space } from '@/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

export function Card({ children, style, onPress }: { children: ReactNode; style?: ViewStyle; onPress?: () => void }) {
  if (onPress) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [styles.card, style, pressed && styles.pressed]}>
        {children}
      </Pressable>
    );
  }
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Button({
  title,
  onPress,
  icon,
  variant = 'primary',
  disabled,
  loading,
}: {
  title: string;
  onPress: () => void;
  icon?: IconName;
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  loading?: boolean;
}) {
  const primary = variant === 'primary';
  const color = primary ? colors.onAccent : variant === 'danger' ? colors.error : colors.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        primary ? styles.buttonPrimary : styles.buttonSecondary,
        variant === 'danger' && { borderColor: colors.error },
        (disabled || loading) && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      {loading ? <ActivityIndicator color={color} /> : icon ? <Ionicons name={icon} size={18} color={color} /> : null}
      <Text style={[styles.buttonText, { color }]}>{title}</Text>
    </Pressable>
  );
}

export function Stat({ label, value, unit, tone }: { label: string; value: string; unit?: string; tone?: 'warning' | 'error' | 'dive' }) {
  return (
    <View style={styles.stat}>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={[styles.statValue, tone && { color: { warning: colors.warning, error: colors.error, dive: colors.dive }[tone] }]}>
        {value}
        {unit ? <Text style={styles.statUnit}> {unit}</Text> : null}
      </Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <View style={styles.sectionRow}>
      <Text style={styles.section}>{children}</Text>
      {right}
    </View>
  );
}

export function Row({
  icon,
  label,
  value,
  onPress,
  tone,
}: {
  icon?: IconName;
  label: string;
  value?: string | null;
  onPress?: () => void;
  tone?: 'danger';
}) {
  const content = (
    <>
      {icon ? <Ionicons name={icon} size={20} color={tone === 'danger' ? colors.error : colors.muted} style={styles.rowIcon} /> : null}
      <Text style={[styles.rowLabel, tone === 'danger' && { color: colors.error }]}>{label}</Text>
      {value ? (
        <Text style={styles.rowValue} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {onPress ? <Ionicons name="chevron-forward" size={18} color={colors.muted} /> : null}
    </>
  );
  return onPress ? (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      {content}
    </Pressable>
  ) : (
    <View style={styles.row}>{content}</View>
  );
}

/** Pill-shaped switch between a few options ("Moje | Wszystkie"). */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  style,
}: {
  value: T;
  options: { value: T; label: string; icon?: IconName }[];
  onChange: (value: T) => void;
  style?: ViewStyle;
}) {
  return (
    <View style={[styles.segTrack, style]} accessibilityRole="tablist">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => !active && onChange(o.value)}
            style={({ pressed }) => [styles.segItem, active && styles.segActive, pressed && !active && styles.pressed]}
          >
            {o.icon ? <Ionicons name={o.icon} size={15} color={active ? colors.onAccent : colors.muted} /> : null}
            <Text style={[styles.segText, active && styles.segTextActive]} numberOfLines={1}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Empty({ icon, title, text, children }: { icon: IconName; title: string; text?: string; children?: ReactNode }) {
  return (
    <View style={styles.empty}>
      <Ionicons name={icon} size={48} color={colors.border} />
      <Text style={styles.emptyTitle}>{title}</Text>
      {text ? <Text style={styles.emptyText}>{text}</Text> : null}
      {children}
    </View>
  );
}

export function Badge({ text, tone }: { text: string; tone: 'warning' | 'error' | 'info' | 'accent' | 'dive' }) {
  const color = { warning: colors.warning, error: colors.error, info: colors.info, accent: colors.accent, dive: colors.dive }[tone];
  return (
    <View style={[styles.badge, { borderColor: color }]}>
      <Text style={[styles.badgeText, { color }]}>{text}</Text>
    </View>
  );
}

export const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.m,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.l,
  },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.4 },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.s,
    borderRadius: radius.m,
    paddingVertical: 14,
    paddingHorizontal: space.l,
  },
  buttonPrimary: { backgroundColor: colors.accent },
  buttonSecondary: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  buttonText: { fontSize: 16, fontWeight: '700' },
  stat: { flexBasis: '30%', flexGrow: 1, paddingVertical: space.s },
  statValue: { color: colors.text, fontSize: 22, fontWeight: '700' },
  statUnit: { color: colors.muted, fontSize: 14, fontWeight: '400' },
  statLabel: { color: colors.muted, fontSize: 12, marginTop: 2 },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space.l, marginBottom: space.s },
  section: { color: colors.muted, fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: space.l,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    gap: space.s,
  },
  rowIcon: { width: 24 },
  rowLabel: { color: colors.text, fontSize: 16, flex: 1 },
  rowValue: { color: colors.muted, fontSize: 15, maxWidth: '55%' },
  empty: { alignItems: 'center', padding: space.xl, gap: space.s, marginTop: 48 },
  emptyTitle: { color: colors.text, fontSize: 18, fontWeight: '700', textAlign: 'center' },
  emptyText: { color: colors.muted, fontSize: 15, textAlign: 'center', marginBottom: space.m },
  segTrack: { flexDirection: 'row', backgroundColor: colors.surfaceAlt, borderRadius: 999, padding: 3, gap: 3 },
  segItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 999,
  },
  segActive: { backgroundColor: colors.accent },
  segText: { color: colors.muted, fontSize: 14, fontWeight: '700' },
  segTextActive: { color: colors.onAccent },
  badge: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, alignSelf: 'flex-start' },
  badgeText: { fontSize: 12, fontWeight: '700' },
});
