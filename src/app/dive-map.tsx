import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { HelpIcon } from '@/components/HelpIcon';
import { SiteMap, SiteMapHandle } from '@/components/SiteMap';

import { listMapDives, listSites, Site } from '@/db/database';
import { useQuery } from '@/db/store';
import { formatDate, formatDepth } from '@/dive/summary';
import { plural, tr } from '@/i18n';
import { getPosition, Position } from '@/location';
import { colors, radius, space } from '@/theme';

/** Full-screen, zoomable map of my dives and my sites (opened from the Start map). */
export default function DiveMapScreen() {
  const sites = useQuery(listSites);
  const dives = useQuery(listMapDives);
  const [position, setPosition] = useState<Position | null>(null);
  const map = useRef<SiteMapHandle>(null);

  useEffect(() => {
    getPosition().then(setPosition);
  }, []);

  const data = useMemo(() => {
    const all = dives.data ?? [];
    const label = (d: (typeof all)[number]) => `${formatDate(d.datetime)} · ${formatDepth(d.maxDepth)} m`;
    const bySite = new Map<number, { id: number; label: string }[]>();
    const firstGps = new Map<number, { lat: number; lon: number }>();
    const points: { id: number; lat: number; lon: number; label: string }[] = [];
    for (const d of all) {
      if (d.siteId !== null) {
        const list = bySite.get(d.siteId) ?? [];
        list.push({ id: d.id, label: label(d) });
        bySite.set(d.siteId, list);
        if (d.lat !== null && d.lon !== null && !firstGps.has(d.siteId)) firstGps.set(d.siteId, { lat: d.lat, lon: d.lon });
      } else if (d.lat !== null && d.lon !== null) {
        points.push({ id: d.id, lat: d.lat, lon: d.lon, label: label(d) });
      }
    }
    // A site without its own GPS is drawn where one of its dives was logged (display only, nothing is saved).
    const mine: Site[] = (sites.data ?? []).map((s) => {
      const gps = s.lat === null ? firstGps.get(s.id) : undefined;
      return gps ? { ...s, lat: gps.lat, lon: gps.lon } : s;
    });
    const shown = mine.filter((s) => s.lat !== null);
    return { mine, bySite, points, places: shown.length, withDives: shown.filter((s) => s.diveCount > 0).length };
  }, [sites.data, dives.data]);

  const locateMe = () => {
    if (position) map.current?.centerOn(position.lat, position.lon, 11);
    getPosition({ fresh: true }).then((p) => {
      if (!p) return;
      setPosition(p);
      map.current?.centerOn(p.lat, p.lon, 11);
    });
  };

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <View style={styles.headerIcons}>
              <Pressable onPress={locateMe} hitSlop={12} accessibilityLabel={tr('Moja pozycja')}>
                <Ionicons name="locate" size={24} color={colors.accent} />
              </Pressable>
              <HelpIcon topic="sites" size={22} />
            </View>
          ),
        }}
      />
      <View style={styles.screen}>
        <SiteMap
          ref={map}
          fit
          mySites={data.mine}
          siteDives={data.bySite}
          divePoints={data.points}
          me={position}
          onOpenSite={(id) => router.push({ pathname: '/site-edit', params: { id: String(id) } })}
          onOpenDive={(id) => router.push({ pathname: '/dive/[id]', params: { id: String(id) } })}
        />
        {sites.data && dives.data ? (
          <View style={styles.legend} pointerEvents="none">
            <View style={[styles.dot, { backgroundColor: colors.warning }]} />
            <Text style={styles.legendText}>
              {`${data.withDives} ${plural(data.withDives, 'miejsce', 'miejsca', 'miejsc')} ${tr('z nurkowaniami')}`}
              {data.places > data.withDives ? ` · ${tr('{n} bez nurkowań', { n: data.places - data.withDives })}` : ''}
            </Text>
            {data.points.length ? (
              <>
                <View style={[styles.dot, styles.small, { backgroundColor: colors.temp }]} />
                <Text style={styles.legendText}>{`${data.points.length} ${tr('bez miejsca')}`}</Text>
              </>
            ) : null}
          </View>
        ) : null}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  headerIcons: { flexDirection: 'row', gap: 18, alignItems: 'center' },
  legend: {
    position: 'absolute',
    top: space.s,
    left: space.m,
    right: space.m,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    alignSelf: 'center',
    gap: 6,
    backgroundColor: colors.overlay,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.m,
    paddingHorizontal: space.m,
    paddingVertical: 6,
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  small: { width: 7, height: 7, marginLeft: 6 },
  legendText: { color: colors.text, fontSize: 12 },
});
