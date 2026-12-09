import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Badge, Card } from '@/components/ui';
import { formatDate } from '@/dive/summary';
import { colors, space } from '@/theme';
import { APP_VERSION, RELEASES } from '@/version';

import { lang, tr } from '@/i18n';

export default function ChangelogScreen() {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {RELEASES.map((r) => (
        <Card key={r.version} style={r.version === APP_VERSION ? styles.current : undefined}>
          <View style={styles.head}>
            <Text style={styles.version}>{r.version}</Text>
            <Badge text={r.kind === 'build' ? tr('nowy APK{v}', { v: r.build ? ` · build ${r.build}` : '' }) : tr('aktualizacja w tle')} tone={r.kind === 'build' ? 'info' : 'accent'} />
            {r.version === APP_VERSION ? <Badge text={tr('masz tę wersję')} tone="warning" /> : null}
          </View>
          <Text style={styles.title}>{lang === 'en' && r.title_en ? r.title_en : r.title}</Text>
          <Text style={styles.date}>{formatDate(r.date)}</Text>
          {(lang === 'en' && r.features_en ? r.features_en : r.features).map((f) => (
            <Text key={f} style={styles.feature}>
              • {f}
            </Text>
          ))}
        </Card>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.l, gap: space.m, paddingBottom: 48 },
  current: { borderColor: colors.accent },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.s, flexWrap: 'wrap' },
  version: { color: colors.accent, fontSize: 20, fontWeight: '800' },
  title: { color: colors.text, fontSize: 16, fontWeight: '700', marginTop: space.s },
  date: { color: colors.muted, fontSize: 12, marginBottom: space.s },
  feature: { color: colors.text, fontSize: 14, lineHeight: 20, marginTop: 2 },
});
