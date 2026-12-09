import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { APP_VERSION } from '@/version';

import { Logo } from './Logo';

export const DAVIT_URL = 'https://davit.com.pl';

/**
 * Header title on every screen: the logo, the screen's title and a line with
 * the app name, version and "by DavIT Futures" (opens davit.com.pl).
 */
export function BrandTitle({ title }: { title?: string }) {
  return (
    <View style={styles.row}>
      <Logo size={32} />
      <View style={styles.texts}>
        <Text style={styles.title} numberOfLines={1}>
          {title || 'SafetyStop'}
        </Text>
        <Text style={styles.sub} numberOfLines={1}>
          {title && title !== 'SafetyStop' ? 'SafetyStop ' : ''}v{APP_VERSION} · by{' '}
          <Text style={styles.link} onPress={() => Linking.openURL(DAVIT_URL).catch(() => {})} suppressHighlighting>
            DavIT Futures
          </Text>
        </Text>
      </View>
    </View>
  );
}

/** Bigger version for the About section. */
export function BrandBlock() {
  return (
    <Pressable onPress={() => Linking.openURL(DAVIT_URL).catch(() => {})} style={styles.block}>
      <Logo size={56} />
      <View style={styles.texts}>
        <Text style={styles.blockTitle}>SafetyStop</Text>
        <Text style={styles.sub}>v{APP_VERSION} · by <Text style={styles.link}>DavIT Futures</Text></Text>
        <Text style={styles.sub}>davit.com.pl</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, maxWidth: 300 },
  texts: { flexShrink: 1 },
  title: { color: colors.text, fontSize: 17, fontWeight: '700' },
  sub: { color: colors.muted, fontSize: 11, marginTop: 1 },
  link: { color: colors.accent, fontWeight: '700' },
  block: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 8 },
  blockTitle: { color: colors.text, fontSize: 22, fontWeight: '800' },
});
