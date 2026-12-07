import * as Location from 'expo-location';

import { diag } from '@/diagnostics';

export type Position = { lat: number; lon: number; accuracy: number | null };

/** Current position, asking for permission when needed. Null if unavailable. */
export async function getPosition(options: { fresh?: boolean } = {}): Promise<Position | null> {
  try {
    let perm = await Location.getForegroundPermissionsAsync();
    if (!perm.granted && perm.canAskAgain) perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) return null;

    if (!options.fresh) {
      const last = await Location.getLastKnownPositionAsync({ maxAge: 10 * 60 * 1000 });
      if (last) return { lat: last.coords.latitude, lon: last.coords.longitude, accuracy: last.coords.accuracy };
    }
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    return { lat: pos.coords.latitude, lon: pos.coords.longitude, accuracy: pos.coords.accuracy };
  } catch (e) {
    diag('W', `Location: ${(e as Error).message}`);
    return null;
  }
}

/** "Malé, Maldives" style label for a position (needs network; null offline). */
export async function describePosition(pos: { lat: number; lon: number }): Promise<string | null> {
  try {
    const [place] = await Location.reverseGeocodeAsync({ latitude: pos.lat, longitude: pos.lon });
    if (!place) return null;
    return [place.city ?? place.district ?? place.subregion, place.country].filter(Boolean).join(', ') || null;
  } catch {
    return null;
  }
}

export function formatDistance(km: number): string {
  return km < 1 ? `${Math.round(km * 1000)} m` : km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`;
}
