import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, TextInput, View } from 'react-native';

import { type HelpBlock, type HelpChapter, helpChapters, isHelpTopic } from '@/data/help';
import { tr } from '@/i18n';
import { colors, radius, space } from '@/theme';

/** In-app help. /help?topic=sync opens with that chapter expanded and scrolled into view. */
export default function HelpScreen() {
  const { topic } = useLocalSearchParams<{ topic?: string }>();
  const chapters = useMemo(() => helpChapters(), []);
  const [open, setOpen] = useState<Set<string>>(() => new Set(isHelpTopic(topic) ? [topic] : []));
  const [query, setQuery] = useState('');
  const scroll = useRef<ScrollViewInstance>(null);
  const scrolled = useRef(false);

  const q = query.trim().toLowerCase();
  const shown = q ? chapters.filter((c) => chapterText(c).toLowerCase().includes(q)) : chapters;

  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <ScrollView ref={scroll} style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.search}>
        <Ionicons name="search" size={18} color={colors.muted} />
        <TextInput value={query} onChangeText={setQuery} placeholder={tr('Szukaj w pomocy…')} placeholderTextColor={colors.muted} style={styles.searchInput} autoCorrect={false} />
        {query ? (
          <Pressable onPress={() => setQuery('')} hitSlop={10}>
            <Ionicons name="close-circle" size={18} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>

      {shown.length === 0 ? <Text style={styles.empty}>{tr('Nic nie znaleziono. Zajrzyj do rozdziału „Problemy i pytania”.')}</Text> : null}

      {shown.map((c) => {
        const expanded = !!q || open.has(c.id);
        return (
          <View
            key={c.id}
            style={styles.chapter}
            onLayout={(e) => {
              if (!scrolled.current && c.id === topic) {
                scrolled.current = true;
                const y = e.nativeEvent.layout.y;
                setTimeout(() => scroll.current?.scrollTo({ y: Math.max(0, y - space.s), animated: false }), 0);
              }
            }}
          >
            <Pressable onPress={() => toggle(c.id)} style={({ pressed }) => [styles.head, pressed && { opacity: 0.7 }]} accessibilityRole="button" accessibilityState={{ expanded }}>
              <Ionicons name={c.icon} size={20} color={colors.accent} />
              <Text style={styles.title}>{c.title}</Text>
              <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} />
            </Pressable>
            {expanded ? (
              <View style={styles.body}>
                {c.blocks.map((b, i) => (
                  <Block key={i} b={b} />
                ))}
                {c.open ? (
                  <Pressable onPress={() => router.push(c.open!.href)} style={({ pressed }) => [styles.open, pressed && { opacity: 0.7 }]}>
                    <Text style={styles.openText}>{tr('Otwórz: {name}', { name: c.open.label })}</Text>
                    <Ionicons name="arrow-forward" size={16} color={colors.accent} />
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </View>
        );
      })}

      <Text style={styles.footer}>{tr('Brakuje czegoś? Strona projektu: davit-futures.github.io/SafetyStop')}</Text>
    </ScrollView>
  );
}

function Block({ b }: { b: HelpBlock }) {
  switch (b.kind) {
    case 'p':
      return <Text style={styles.text}>{b.text}</Text>;
    case 'h':
      return <Text style={styles.h}>{b.text}</Text>;
    case 'qa':
      return (
        <View style={styles.qa}>
          <Text style={styles.q}>{b.q}</Text>
          <Text style={styles.text}>{b.a}</Text>
        </View>
      );
    case 'steps':
    case 'list':
      return (
        <View style={styles.list}>
          {b.items.map((text, i) => (
            <View key={i} style={styles.item}>
              {b.kind === 'steps' ? (
                <View style={styles.num}>
                  <Text style={styles.numText}>{i + 1}</Text>
                </View>
              ) : (
                <View style={styles.dot} />
              )}
              <Text style={[styles.text, styles.itemText]}>{text}</Text>
            </View>
          ))}
        </View>
      );
  }
}

function chapterText(c: HelpChapter): string {
  return [c.title, ...c.blocks.flatMap((b) => (b.kind === 'steps' || b.kind === 'list' ? b.items : b.kind === 'qa' ? [b.q, b.a] : [b.text]))].join(' ');
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.l, paddingBottom: 48, gap: space.s },
  search: { flexDirection: 'row', alignItems: 'center', gap: space.s, backgroundColor: colors.surface, borderRadius: radius.m, borderWidth: 1, borderColor: colors.border, paddingHorizontal: space.m, marginBottom: space.s },
  searchInput: { flex: 1, color: colors.text, fontSize: 15, paddingVertical: 10 },
  empty: { color: colors.muted, fontSize: 14, textAlign: 'center', marginVertical: space.l },
  chapter: { backgroundColor: colors.surface, borderRadius: radius.m, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.m, paddingVertical: 14, paddingHorizontal: space.l },
  title: { flex: 1, color: colors.text, fontSize: 16, fontWeight: '700' },
  body: { paddingHorizontal: space.l, paddingBottom: space.l, gap: space.m },
  text: { color: colors.text, fontSize: 14, lineHeight: 21 },
  h: { color: colors.muted, fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6, marginTop: space.s },
  qa: { gap: 2 },
  q: { color: colors.text, fontSize: 14, fontWeight: '700' },
  list: { gap: space.s },
  item: { flexDirection: 'row', gap: space.s, alignItems: 'flex-start' },
  itemText: { flex: 1 },
  num: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  numText: { color: colors.onAccent, fontSize: 12, fontWeight: '800' },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent, marginTop: 8, marginHorizontal: 4 },
  open: { flexDirection: 'row', alignItems: 'center', gap: space.s, alignSelf: 'flex-start', paddingVertical: 6 },
  openText: { color: colors.accent, fontSize: 15, fontWeight: '700' },
  footer: { color: colors.muted, fontSize: 12, textAlign: 'center', marginTop: space.l },
});
