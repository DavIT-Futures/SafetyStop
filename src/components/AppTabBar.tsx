import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors } from '@/theme';

import { tr } from '@/i18n';

export type TabName = 'index' | 'logbook' | 'sync' | 'sites' | 'more';

/** The five main tabs, shared by the real tab bar and the copy under other screens. */
export const TABS: { name: TabName; href: '/' | '/logbook' | '/sync' | '/sites' | '/more'; title: () => string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { name: 'index', href: '/', title: () => tr('Start'), icon: 'speedometer-outline' },
  { name: 'logbook', href: '/logbook', title: () => tr('Logbook'), icon: 'book-outline' },
  { name: 'sync', href: '/sync', title: () => tr('Zgraj'), icon: 'bluetooth' },
  { name: 'sites', href: '/sites', title: () => tr('Miejsca'), icon: 'location-outline' },
  { name: 'more', href: '/more', title: () => tr('Więcej'), icon: 'ellipsis-horizontal' },
];

/** Which tab a screen outside the tabs belongs to (lit in the bar under it). */
const OWNER: Record<string, TabName> = {
  'dive/[id]': 'logbook',
  profile: 'logbook',
  'dive-map': 'index',
  'dive-card': 'logbook',
  'logbook-pdf': 'logbook',
  duplicates: 'logbook',
  trash: 'logbook',
  stats: 'index',
  world: 'index',
  computers: 'sync',
  'device-name': 'sync',
  'site-picker': 'sites',
  'site-edit': 'sites',
  'map-pick': 'sites',
  groups: 'sites',
  'group/[id]': 'sites',
  'group-share': 'sites',
  join: 'sites',
  moderation: 'sites',
};

/**
 * The bottom menu under every screen that is not one of the tabs, so the five
 * tabs are always one tap away. Tapping goes back to the tabs (closing the
 * screens on top) and opens that tab. Handles the Android navigation bar inset.
 */
export function AppTabBar({ route }: { route: string }) {
  const insets = useSafeAreaInsets();
  const [keyboard, setKeyboard] = useState(false);
  useEffect(() => {
    // The keyboard covers the bottom anyway; hide the bar so it doesn't ride on top of it.
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setKeyboard(true));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKeyboard(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  if (keyboard) return null;
  const active = OWNER[route] ?? 'more';
  return (
    <View style={[styles.bar, { paddingBottom: insets.bottom }]}>
      {TABS.map((t) => {
        const color = t.name === active ? colors.accent : colors.muted;
        return (
          <Pressable key={t.name} style={({ pressed }) => [styles.tab, pressed && { opacity: 0.6 }]} onPress={() => router.dismissTo(t.href)} accessibilityRole="tab" accessibilityLabel={t.title()}>
            <Ionicons name={t.icon} size={24} color={color} />
            <Text style={[styles.label, { color }]} numberOfLines={1}>
              {t.title()}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', backgroundColor: colors.surface, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 6, paddingBottom: 4, minHeight: 52, gap: 2 },
  label: { fontSize: 11, fontWeight: '500' },
});
