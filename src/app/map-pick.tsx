import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { SiteMap, SiteMapHandle } from '@/components/SiteMap';
import { Button } from '@/components/ui';
import { listSites } from '@/db/database';
import { useQuery } from '@/db/store';
import { getPosition, Position } from '@/location';
import { deliverPick } from '@/map/pickStore';
import { colors, space } from '@/theme';

import { tr } from '@/i18n';

/** Full-screen map: tap (or drag the pin) to choose a position. */
export default function MapPick() {
  const params = useLocalSearchParams<{ lat?: string; lon?: string }>();
  const start = params.lat && params.lon ? { lat: Number(params.lat), lon: Number(params.lon) } : null;
  const [picked, setPicked] = useState(start);
  const sites = useQuery(listSites);
  const map = useRef<SiteMapHandle>(null);
  const [me, setMe] = useState<Position | null>(null);

  useEffect(() => {
    getPosition().then((p) => {
      if (!p) return;
      setMe(p);
      if (!start) map.current?.centerOn(p.lat, p.lon, 11);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View style={styles.screen}>
      <SiteMap
        ref={map}
        catalog
        pickMode
        pick={start}
        mySites={sites.data}
        me={me}
        initial={start ? { ...start, zoom: 13 } : null}
        onPick={(lat, lon) => setPicked({ lat, lon })}
      />
      <View style={styles.bar}>
        <Text style={styles.coords}>{picked ? `${picked.lat.toFixed(5)}, ${picked.lon.toFixed(5)}` : tr('Stuknij mapę albo punkt z bazy')}</Text>
        <Button
          title={tr('Użyj tego położenia')}
          icon="checkmark"
          disabled={!picked}
          onPress={() => {
            if (picked) deliverPick(picked);
            router.back();
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  bar: { padding: space.l, gap: space.s, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  coords: { color: colors.muted, fontSize: 14, textAlign: 'center' },
});
