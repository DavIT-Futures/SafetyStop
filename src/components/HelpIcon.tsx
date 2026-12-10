import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, ViewStyle } from 'react-native';

import type { HelpTopic } from '@/data/help';
import { tr } from '@/i18n';
import { colors } from '@/theme';

/** Small ⓘ next to a feature: opens in-app help on that feature's chapter. */
export function HelpIcon({ topic, size = 18, style }: { topic: HelpTopic; size?: number; style?: ViewStyle }) {
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/help', params: { topic } })}
      hitSlop={10}
      style={({ pressed }) => [style, pressed && { opacity: 0.5 }]}
      accessibilityRole="button"
      accessibilityLabel={tr('Pomoc')}
    >
      <Ionicons name="information-circle-outline" size={size} color={colors.muted} />
    </Pressable>
  );
}

/** The same icon for a screen header (headerRight). Tab headers need their own margin, stack headers pad it. */
export function HeaderHelp({ topic, tab }: { topic: HelpTopic; tab?: boolean }) {
  return <HelpIcon topic={topic} size={22} style={tab ? { marginRight: 16 } : undefined} />;
}
