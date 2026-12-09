import { computeStats, diveCountry, flag, latestTrip } from '@/dive/stats';

import { statsDive } from './helpers/statsDive';

jest.mock('@/db/database', () => ({}));

describe('flag', () => {
  test('emoji flag for an ISO code', () => {
    expect(flag('MV')).toBe('🇲🇻');
    expect(flag('pl')).toBe('🇵🇱');
  });
  test('a wave for anything else', () => {
    expect(flag(null)).toBe('🌊');
    expect(flag('')).toBe('🌊');
    expect(flag('POL')).toBe('🌊');
    expect(flag('1A')).toBe('🌊');
  });
});

describe('diveCountry', () => {
  test("the site's country code wins", () => {
    expect(diveCountry(statsDive({ siteCountry: 'eg', lat: 4.2, lon: 73.5 }))).toEqual({ cc: 'EG', name: 'Egipt' });
  });
  test('else the nearest catalog site to the GPS position (Thistlegorm → Egypt)', () => {
    expect(diveCountry(statsDive({ lat: 27.81, lon: 33.92 }))?.cc).toBe('EG');
  });
  test("else the site's GPS", () => {
    expect(diveCountry(statsDive({ siteLat: 27.81, siteLon: 33.92 }))?.cc).toBe('EG');
  });
  test('else the last part of the region, in Polish or English', () => {
    expect(diveCountry(statsDive({ siteRegion: 'Ari Atoll, Malediwy' }))).toEqual({ cc: 'MV', name: 'Malediwy' });
    expect(diveCountry(statsDive({ siteRegion: 'Hurghada, Egypt' }))?.cc).toBe('EG');
  });
  test('an unknown region is kept as a name without code', () => {
    expect(diveCountry(statsDive({ siteRegion: 'Atlantyda' }))).toEqual({ cc: null, name: 'Atlantyda' });
  });
  test('nothing known: null (open ocean far from any site)', () => {
    expect(diveCountry(statsDive())).toBeNull();
    expect(diveCountry(statsDive({ lat: -50, lon: -140 }))).toBeNull();
  });
});

describe('latestTrip', () => {
  test('dive days with gaps up to 3 days form the newest trip', () => {
    const dives = [
      statsDive({ datetime: '2024-01-10T10:00:00' }),
      statsDive({ datetime: '2024-05-01T09:00:00', maxDepth: 22, siteCountry: 'EG' }),
      statsDive({ datetime: '2024-05-01T14:00:00', maxDepth: 15, siteCountry: 'EG' }),
      statsDive({ datetime: '2024-05-04T09:00:00', maxDepth: 30, durationSec: 3000, siteCountry: 'EG' }),
    ];
    const trip = latestTrip(dives)!;
    expect(trip.dives).toBe(3);
    expect(trip.days).toBe(2);
    expect(trip.from).toBe('2024-05-01T09:00:00');
    expect(trip.to).toBe('2024-05-04T09:00:00');
    expect(trip.maxDepth).toBe(30);
    expect(trip.totalSec).toBe(2700 + 2700 + 3000);
    expect(trip.countries).toEqual(['Egipt']);
    expect(trip.recent).toBe(false);
  });
  test('a 4-day gap starts a new trip', () => {
    const trip = latestTrip([statsDive({ datetime: '2024-05-01T09:00:00' }), statsDive({ datetime: '2024-05-05T09:00:00' })]);
    expect(trip!.dives).toBe(1);
  });
  test('recent when the last dive was within 4 days', () => {
    const today = new Date().toISOString().slice(0, 10);
    expect(latestTrip([statsDive({ datetime: `${today}T08:00:00` })])!.recent).toBe(true);
  });
  test('null without dated dives; dives without depth are fine', () => {
    expect(latestTrip([])).toBeNull();
    expect(latestTrip([statsDive({ datetime: null })])).toBeNull();
    expect(latestTrip([statsDive({ maxDepth: null })])!.maxDepth).toBeNull();
  });
});

describe('computeStats', () => {
  const dives = [
    statsDive({ datetime: '2023-08-01T10:00:00', maxDepth: 12, durationSec: 1800, tempMin: 18, siteName: 'Hańcza', siteId: 1, siteCountry: 'PL' }),
    statsDive({ datetime: '2024-05-01T10:00:00', maxDepth: 30, durationSec: 3000, tempMin: 27, o2: 32, siteName: 'SS Thistlegorm', siteId: 2, siteCountry: 'EG', fastAscents: 1, maxAscentRate: 14 }),
    statsDive({ datetime: '2024-05-01T14:00:00', maxDepth: 18, durationSec: 2400, tempMin: 28, siteName: 'SS Thistlegorm', siteId: 2, siteCountry: 'EG', ascentWarnings: 2 }),
    statsDive({ datetime: '2024-05-02T09:00:00', maxDepth: null, durationSec: null, tempMin: null, lat: 27.81, lon: 33.92 }),
  ];
  const s = computeStats(dives);

  test('totals', () => {
    expect(s.total).toBe(4);
    expect(s.totalSec).toBe(1800 + 3000 + 2400);
    expect(s.days).toBe(3);
    expect(s.maxDepth).toBe(30);
    expect(s.avgDepth).toBeCloseTo(20);
    expect(s.avgMin).toBeCloseTo(7200 / 4 / 60);
    expect(s.nitrox).toBe(1);
  });
  test('records', () => {
    expect(s.deepest?.maxDepth).toBe(30);
    expect(s.longest?.durationSec).toBe(3000);
    expect(s.coldest?.tempMin).toBe(18);
    expect(s.warmest?.tempMin).toBe(28);
    expect(s.fastest?.maxAscentRate).toBe(14);
  });
  test('ascent safety', () => {
    expect(s.withAlarm).toBe(1);
    expect(s.withFast).toBe(1);
    expect(s.last10Fast).toBe(2);
    expect(s.last10Count).toBe(4);
  });
  test('years, newest first, with hours', () => {
    expect(s.years.map((y) => [y.label, y.value])).toEqual([
      ['2024', 3],
      ['2023', 1],
    ]);
    expect(s.years[1].detail).toBe('30 min');
  });
  test('countries and sites', () => {
    expect(s.countries.map((c) => [c.cc, c.dives, c.sites])).toEqual([
      ['EG', 3, 1],
      ['PL', 1, 1],
    ]);
    expect(s.countries[0].last).toBe('2024-05-02T09:00:00');
    expect(s.countryBars[0].label).toContain('Egipt');
    expect(s.siteCount).toBe(2);
    expect(s.sites[0]).toEqual({ label: 'SS Thistlegorm', value: 2 });
    expect(s.unassigned).toBe(1);
    expect(s.noGps).toBe(3);
    expect(s.last?.datetime).toBe('2024-05-02T09:00:00');
  });
  test('an empty logbook', () => {
    const e = computeStats([]);
    expect(e).toMatchObject({ total: 0, totalSec: 0, maxDepth: null, avgDepth: null, avgMin: null, deepest: null, last: null, trip: null });
    expect(e.years).toEqual([]);
  });
});
