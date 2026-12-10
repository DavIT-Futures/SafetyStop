import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, SectionList, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button } from '@/components/ui';
import { adoptCommunitySite, listCommunitySites, syncCommunity } from '@/cloud/community';
import { SiteChoiceRow } from '@/components/SiteChoiceRow';
import { Choice, nearbyChoices, searchChoices } from '@/data/nearby';
import { adoptCatalogSite, countUnassignedOnDay, getDive, listSites, setDiveSite, setSiteForDay, Site } from '@/db/database';
import { useQuery } from '@/db/store';
import { distanceKm } from '@/dive/analysis';
import { getPosition, Position } from '@/location';
import { colors, space } from '@/theme';

import { plural, tr } from '@/i18n';

type PickerItem = Choice | { kind: 'more'; key: string; more: boolean; less: boolean };

const FIRST = 5;
const STEP = 30;
/** A dive GPS farther than this from the chosen site belongs to another place. */
const MOVE_KM = 10;
type PickerSection = { key: string; title: string; data: PickerItem[] };

/** Pick (or create) the site of a dive. Nearest sites first when GPS is available. */
export default function SitePicker() {
  const { diveId, q } = useLocalSearchParams<{ diveId: string; q?: string }>();
  const id = Number(diveId);
  const sites = useQuery(listSites);
  const dive = useQuery(() => getDive(id), [id]);
  const [query, setQuery] = useState(q ?? '');
  const community = useQuery(listCommunitySites);
  const [position, setPosition] = useState<Position | null>(null);
  const [limit, setLimit] = useState(FIRST);

  useEffect(() => {
    getPosition().then(setPosition);
    syncCommunity();
  }, []);

  // The dive's own GPS beats the phone's current position.
  const divePos = dive.data?.lat != null && dive.data?.lon != null ? { lat: dive.data.lat, lon: dive.data.lon } : null;
  const ref = divePos ?? position;

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (sites.data ?? [])
      .filter((s) => !q || s.name.toLowerCase().includes(q) || (s.region ?? '').toLowerCase().includes(q))
      .map((s) => ({
        site: s,
        km: ref && s.lat !== null && s.lon !== null ? distanceKm(ref, { lat: s.lat, lon: s.lon }) : null,
      }));
    if (ref) list.sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity));
    return list;
  }, [sites.data, query, ref?.lat, ref?.lon]); // eslint-disable-line react-hooks/exhaustive-deps

  const deferredQuery = useDeferredValue(query);
  // Catalog and other users' sites: nearest first (5, then 30 more per tap, back to 5), or matching the typed name.
  const otherItems = useMemo((): PickerItem[] => {
    const q = deferredQuery.trim();
    const mine = sites.data ?? [];
    const found = q.length >= 2 ? searchChoices(q, ref, mine, community.data ?? [], limit) : ref ? nearbyChoices(ref, mine, community.data ?? [], { limit: limit + 1, maxKm: limit > FIRST ? 300 : 50, withMine: false }) : [];
    const more = found.length > limit;
    const less = limit > FIRST;
    return more || less ? [...found.slice(0, limit), { kind: 'more', key: 'more', more, less }] : found;
  }, [sites.data, community.data, deferredQuery, ref?.lat, ref?.lon, limit]); // eslint-disable-line react-hooks/exhaustive-deps

  const chooseOther = async (c: Choice) => {
    if (c.kind === 'mine') return choose(c.site);
    const siteId = c.kind === 'catalog' ? await adoptCatalogSite(c.entry) : await adoptCommunitySite(c.entry);
    await choose({ id: siteId, name: c.entry.name, lat: c.entry.lat, lon: c.entry.lon });
  };

  /**
   * The user's choice wins: when the dive's own GPS is far from the chosen
   * site (another place), the dive takes the site's position. A GPS typed in
   * by hand or taken from a photo is only replaced after asking.
   */
  const choose = async (site: Pick<Site, 'id' | 'name' | 'lat' | 'lon'> | null) => {
    const d = dive.data;
    const far =
      site && d && d.lat !== null && d.lon !== null && site.lat !== null && site.lon !== null
        ? distanceKm({ lat: d.lat, lon: d.lon }, { lat: site.lat, lon: site.lon })
        : 0;
    let gps = site && site.lat !== null && site.lon !== null && far > MOVE_KM ? { lat: site.lat, lon: site.lon } : null;
    if (gps && (d?.gpsSource === 'manual' || d?.gpsSource === 'photo')) {
      const replace = await new Promise<boolean>((resolve) =>
        Alert.alert(
          tr('Zamienić GPS nurkowania?'),
          tr('GPS tego nurkowania jest {km} km od „{name}”. Ustawić GPS miejsca?', { km: Math.round(far), name: site!.name }),
          [
            { text: tr('Zostaw mój GPS'), style: 'cancel', onPress: () => resolve(false) },
            { text: tr('Ustaw GPS miejsca'), onPress: () => resolve(true) },
          ],
          { cancelable: true, onDismiss: () => resolve(false) },
        ),
      );
      if (!replace) gps = null;
    }
    await setDiveSite(id, site?.id ?? null, gps);
    const datetime = d?.datetime;
    if (site && datetime) {
      const others = await countUnassignedOnDay(datetime, id);
      if (others > 0) {
        Alert.alert(
          tr('Inne nurkowania z tego dnia'),
          tr('{others} {v} z tego dnia nie ma miejsca. Ustawić „{name}” także dla nich?', { others, v: plural(others, 'nurkowanie', 'nurkowania', 'nurkowań'), name: site.name }),
          [
            { text: tr('Tylko to'), style: 'cancel', onPress: () => router.back() },
            {
              text: tr('Wszystkie'),
              onPress: async () => {
                await setSiteForDay(datetime, site.id);
                router.back();
              },
            },
          ],
        );
        return;
      }
    }
    router.back();
  };

  return (
    <View style={styles.screen}>
      <View style={styles.search}>
        <Ionicons name="search" size={18} color={colors.muted} />
        <TextInput
          style={styles.searchInput}
          placeholder={tr('Szukaj miejsca')}
          placeholderTextColor={colors.muted}
          value={query}
          onChangeText={setQuery}
          autoFocus={false}
        />
      </View>

      <Button
        title={query.trim() ? tr('Dodaj „{trim}”', { trim: query.trim() }) : tr('Nowe miejsce')}
        icon="add"
        onPress={() => router.push({ pathname: '/site-edit', params: { diveId: String(id), name: query.trim() } })}
      />

      <SectionList<PickerItem, PickerSection>
        sections={(
          [
          { key: 'mine', title: tr('Moje miejsca'), data: items.map((i) => ({ kind: 'mine' as const, key: `m${i.site.id}`, ...i })) },
          {
            key: 'catalog',
            title: query.trim() ? tr('Baza miejsc i miejsca od użytkowników') : tr('W pobliżu: baza miejsc i od użytkowników'),
            data: otherItems,
          },
          ] as PickerSection[]
        ).filter((sec) => sec.data.length > 0)}
        keyExtractor={(item) => item.key}
        keyboardShouldPersistTaps="handled"
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ paddingVertical: space.m }}
        renderSectionHeader={({ section }) => <Text style={styles.sectionTitle}>{section.title}</Text>}
        ListHeaderComponent={
          dive.data?.siteId ? (
            <Pressable style={styles.row} onPress={() => choose(null)}>
              <Ionicons name="close-circle-outline" size={22} color={colors.muted} />
              <Text style={[styles.name, { color: colors.muted }]}>{tr('Usuń miejsce z nurkowania')}</Text>
            </Pressable>
          ) : undefined
        }
        ListEmptyComponent={
          sites.loading ? undefined : (
            <Text style={styles.empty}>{query ? tr('Brak pasujących miejsc. Dodaj je jako nowe.') : tr('Brak miejsc w pobliżu.')}</Text>
          )
        }
        renderItem={({ item }) => {
          if (item.kind === 'more') {
            return (
              <View style={styles.moreRow}>
                {item.more ? (
                  <Pressable style={({ pressed }) => [styles.more, pressed && { opacity: 0.7 }]} onPress={() => setLimit((n) => n + STEP)}>
                    <Ionicons name="chevron-down" size={18} color={colors.accent} />
                    <Text style={styles.moreText}>{tr('Pokaż kolejne {n}', { n: STEP })}</Text>
                  </Pressable>
                ) : null}
                {item.less ? (
                  <Pressable style={({ pressed }) => [styles.more, pressed && { opacity: 0.7 }]} onPress={() => setLimit(FIRST)}>
                    <Ionicons name="chevron-up" size={18} color={colors.accent} />
                    <Text style={styles.moreText}>{tr('Zwiń')}</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          }
          if (item.kind !== 'mine') return <SiteChoiceRow choice={item} onPress={() => chooseOther(item)} style={styles.row} />;
          return <SiteChoiceRow choice={item} selected={item.site.id === dive.data?.siteId} onPress={() => choose(item.site)} style={styles.row} />;
        }}
      />
      <Text style={styles.legend}>{tr('Przytrzymaj miejsce od użytkownika, żeby je zgłosić.')}</Text>
      <Text style={styles.attribution}>{tr('Baza miejsc: © OpenStreetMap contributors (ODbL)')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background, padding: space.l, gap: space.m },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: space.m,
  },
  searchInput: { flex: 1, color: colors.text, fontSize: 16, paddingVertical: 12 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingVertical: space.m,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  name: { color: colors.text, fontSize: 16, fontWeight: '600' },
  meta: { color: colors.muted, fontSize: 13, marginTop: 2 },
  empty: { color: colors.muted, textAlign: 'center', marginTop: space.xl },
  sectionTitle: { color: colors.muted, fontSize: 13, fontWeight: '700', textTransform: 'uppercase', marginTop: space.m, marginBottom: 4 },
  more: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: space.m },
  moreRow: { flexDirection: 'row', justifyContent: 'space-around' },
  moreText: { color: colors.accent, fontSize: 15, fontWeight: '600' },
  legend: { color: colors.muted, fontSize: 11, textAlign: 'center' },
  attribution: { color: colors.muted, fontSize: 10, textAlign: 'center', opacity: 0.7 },
});
