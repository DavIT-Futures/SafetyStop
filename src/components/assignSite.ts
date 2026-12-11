import { router } from 'expo-router';
import { Alert } from 'react-native';

import { countUnassignedOnDay, DiveDetail, setDiveSite, setSiteForDay, Site } from '@/db/database';
import { distanceKm } from '@/dive/analysis';

import { plural, tr } from '@/i18n';

/** A dive GPS farther than this from the chosen site belongs to another place. */
const MOVE_KM = 10;

/**
 * Set (or clear) the site of a dive, then go back to the dive. The user's
 * choice wins: when the dive's own GPS is far from the chosen site (another
 * place), the dive takes the site's position. A GPS typed in by hand or taken
 * from a photo is only replaced after asking. Offers the same site for other
 * dives of that day that have none.
 */
export async function assignDiveSite(dive: Pick<DiveDetail, 'id' | 'lat' | 'lon' | 'gpsSource' | 'datetime'>, site: Pick<Site, 'id' | 'name' | 'lat' | 'lon'> | null): Promise<void> {
  const d = dive;
  const far = site && d.lat !== null && d.lon !== null && site.lat !== null && site.lon !== null ? distanceKm({ lat: d.lat, lon: d.lon }, { lat: site.lat, lon: site.lon }) : 0;
  let gps = site && site.lat !== null && site.lon !== null && far > MOVE_KM ? { lat: site.lat, lon: site.lon } : null;
  if (gps && (d.gpsSource === 'manual' || d.gpsSource === 'photo')) {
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
  await setDiveSite(d.id, site?.id ?? null, gps);
  const datetime = d.datetime;
  if (site && datetime) {
    const others = await countUnassignedOnDay(datetime, d.id);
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
}
