import { File, Paths } from 'expo-file-system';
import { useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, useWindowDimensions, View } from 'react-native';
import type Svg from 'react-native-svg';

import { Button } from '@/components/ui';
import { countryName } from '@/data/catalog';
import { getDive, listSites } from '@/db/database';
import { useQuery } from '@/db/store';
import { analyzeDive } from '@/dive/analysis';
import { tr } from '@/i18n';
import { CARD_H, CARD_MAP, CARD_W, DiveCard } from '@/share/DiveCard';
import { placeMap, type PlaceMap } from '@/share/placeMap';
import { colors, radius, space } from '@/theme';

/** Preview of the dive card and sharing it as a PNG (WhatsApp, Instagram…). */
export default function DiveCardScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const diveId = Number(id);
  const { data: dive } = useQuery(() => getDive(diveId), [diveId]);
  const sites = useQuery(listSites);
  const analysis = useMemo(() => (dive ? analyzeDive(dive.raw) : null), [dive]);
  const [showGps, setShowGps] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showMap, setShowMap] = useState(true);
  const [loaded, setLoaded] = useState<{ key: string; map: PlaceMap | null } | null>(null);
  const card = useRef<Svg>(null);
  const { width } = useWindowDimensions();

  const site = sites.data?.find((s) => s.id === dive?.siteId);
  const place = site ? [site.region, site.country ? countryName(site.country) : null].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(', ') || null : null;

  const lat = dive ? (dive.lat ?? dive.siteLat) : null;
  const lon = dive ? (dive.lon ?? dive.siteLon) : null;
  const mapKey = lat !== null && lon !== null ? `${lat},${lon}` : null;
  useEffect(() => {
    if (!showMap || lat === null || lon === null) return;
    let live = true;
    placeMap({ lat, lon }, CARD_MAP).then((m) => live && setLoaded({ key: `${lat},${lon}`, map: m }));
    return () => {
      live = false;
    };
  }, [showMap, lat, lon]);
  const hasPosition = mapKey !== null;
  const map = !showMap || !hasPosition ? null : loaded?.key === mapKey ? loaded.map : 'loading';
  const cardMap = map === 'loading' ? null : map;

  const share = () => {
    if (!card.current || !dive) return;
    setBusy(true);
    card.current.toDataURL(
      async (base64: string) => {
        try {
          const file = new File(Paths.cache, `SafetyStop-${dive.number}.png`);
          if (file.exists) file.delete();
          await file.write(base64, { encoding: 'base64' });
          await Sharing.shareAsync(file.uri, { mimeType: 'image/png', dialogTitle: tr('Udostępnij kartę nurkowania') });
        } catch (e) {
          Alert.alert(tr('Nie udało się'), (e as Error).message);
        } finally {
          setBusy(false);
        }
      },
      { width: CARD_W, height: CARD_H },
    );
  };

  if (!dive || !analysis) return <View style={styles.screen} />;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.preview}>
        <DiveCard ref={card} dive={dive} analysis={analysis} place={place} showGps={showGps} map={cardMap} width={width - space.l * 2} />
      </View>
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>{tr('Pokaż GPS na karcie')}</Text>
          <Text style={styles.hint}>{tr('Wyłącz, jeśli to Twoje tajne miejsce.')}</Text>
        </View>
        <Switch value={showGps} onValueChange={setShowGps} trackColor={{ true: colors.accent, false: colors.border }} thumbColor="#FFFFFF" />
      </View>
      {hasPosition ? (
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>{tr('Mapa okolicy')}</Text>
            <Text style={styles.hint}>
              {showMap && map === 'loading'
                ? tr('Pobieram mapę…')
                : showMap && !map
                  ? tr('Brak mapy, sprawdź internet.')
                  : tr('Zdjęcie satelitarne rafy z najbliższą wyspą.')}
            </Text>
          </View>
          <Switch value={showMap} onValueChange={setShowMap} trackColor={{ true: colors.accent, false: colors.border }} thumbColor="#FFFFFF" />
        </View>
      ) : null}
      <Button title={tr('Udostępnij obrazek')} icon="share-social-outline" onPress={share} loading={busy || (showMap && map === 'loading')} />
      <Text style={styles.hint}>{tr('Obrazek 1080×1350, w sam raz na Instagram i WhatsApp.')}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.l, gap: space.m, paddingBottom: 48 },
  preview: { borderRadius: radius.l, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  label: { color: colors.text, fontSize: 15, fontWeight: '600' },
  hint: { color: colors.muted, fontSize: 13 },
});
