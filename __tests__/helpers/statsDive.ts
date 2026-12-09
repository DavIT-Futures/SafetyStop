import type { StatsDive } from '@/db/database';

let id = 1;
export function statsDive(p: Partial<StatsDive> = {}): StatsDive {
  return {
    id: id++,
    datetime: '2024-05-01T10:00:00',
    durationSec: 2700,
    maxDepth: 18,
    tempMin: 26,
    ascentWarnings: 0,
    fastAscents: 0,
    maxAscentRate: 8,
    o2: 21,
    siteId: null,
    siteName: null,
    siteCountry: null,
    siteRegion: null,
    lat: null,
    lon: null,
    siteLat: null,
    siteLon: null,
    ...p,
  };
}
