import { continentName, depthBars, durationBars, monthBars, tempBars, worldStats, yearBars } from '@/dive/world';
import { project, worldCountry } from '@/map/world';

import { statsDive } from './helpers/statsDive';

jest.mock('@/db/database', () => ({}));

describe('worldStats', () => {
  test('countries, continents and nearby dives merged into one map point', () => {
    const w = worldStats([
      statsDive({ siteCountry: 'EG', lat: 27.81, lon: 33.92, siteName: 'SS Thistlegorm' }),
      statsDive({ siteCountry: 'EG', lat: 27.815, lon: 33.925, siteName: 'SS Thistlegorm' }),
      statsDive({ siteCountry: 'EG', lat: 27.2, lon: 33.9, siteName: 'Abu Ramada' }),
      statsDive({ siteCountry: 'PL', siteName: 'Hańcza' }),
    ]);
    expect(w.total).toBe(4);
    expect(w.visited.get('EG')).toBe(3);
    expect(w.visited.get('PL')).toBe(1);
    expect(w.continents.get('Africa')).toBe(3);
    expect(w.continents.get('Europe')).toBe(1);
    expect(w.points).toHaveLength(2);
    expect(w.points[0]).toMatchObject({ dives: 2, label: 'SS Thistlegorm', cc: 'EG' });
  });
  test('a point without names is labelled generically', () => {
    const w = worldStats([statsDive({ lat: 10, lon: 10 })]);
    expect(w.points[0].label).toBe('Nurkowanie');
  });
});

describe('charts', () => {
  test('monthBars: 12 months ending with the newest dive, across the year boundary', () => {
    const bars = monthBars([statsDive({ datetime: '2023-12-05T10:00:00' }), statsDive({ datetime: '2024-02-01T10:00:00' }), statsDive({ datetime: '2024-02-03T10:00:00' })]);
    expect(bars).toHaveLength(12);
    expect(bars[11]).toMatchObject({ key: '2024-02', value: 2, label: 'lut' });
    expect(bars[9]).toMatchObject({ key: '2023-12', value: 1, detail: '2023' });
    expect(bars[0].key).toBe('2023-03');
    expect(monthBars([])).toEqual([]);
  });
  test('yearBars fills years without dives', () => {
    const bars = yearBars([statsDive({ datetime: '2019-01-01T10:00:00' }), statsDive({ datetime: '2022-01-01T10:00:00' })]);
    expect(bars.map((b) => [b.label, b.value])).toEqual([
      ["'19", 1],
      ["'20", 0],
      ["'21", 0],
      ["'22", 1],
    ]);
    expect(yearBars([statsDive({ datetime: null })])).toEqual([]);
  });
  test('depthBars uses certification ranges', () => {
    const bars = depthBars([9.9, 10, 18, 29.9, 30, 45].map((maxDepth) => statsDive({ maxDepth })).concat(statsDive({ maxDepth: null })));
    expect(bars.map((b) => [b.label, b.value])).toEqual([
      ['0–10', 1],
      ['10–18', 1],
      ['18–30', 2],
      ['30–40', 1],
      ['40+', 1],
    ]);
  });
  test('durationBars in minutes', () => {
    const bars = durationBars([20, 30, 50, 61, 90].map((m) => statsDive({ durationSec: m * 60 })));
    expect(bars.map((b) => [b.label, b.value])).toEqual([
      ['<30', 1],
      ['30–45', 1],
      ['45–60', 1],
      ['60–75', 1],
      ['75+', 1],
    ]);
  });
  test('tempBars in 2 °C steps', () => {
    const bars = tempBars([4, 5.5, 27, 28.9].map((tempMin) => statsDive({ tempMin })));
    expect(bars[0]).toMatchObject({ label: '4°', value: 2, detail: '4–6 °C' });
    expect(bars[bars.length - 1]).toMatchObject({ label: '28°', value: 1 });
    expect(bars.reduce((n, b) => n + b.value, 0)).toBe(4);
    expect(tempBars([])).toEqual([]);
  });
  test('tempBars with sub-zero water', () => {
    const bars = tempBars([-1.5, 2].map((tempMin) => statsDive({ tempMin })));
    expect(bars.reduce((n, b) => n + b.value, 0)).toBe(2);
    expect(bars[0].label).toBe('-2°');
  });
  test('continent names', () => {
    expect(continentName('Europe')).toBe('Europa');
    expect(continentName('Antarctica')).toBe('Antarctica');
  });
});

describe('map projection', () => {
  test('known countries have shapes and continents', () => {
    expect(worldCountry('pl')).toMatchObject({ cc: 'PL', ct: 'Europe' });
    expect(worldCountry('MV')?.ct).toBe('Asia');
    expect(worldCountry('XX')).toBeNull();
    expect(worldCountry(null)).toBeNull();
  });
  test('north is up, east is right', () => {
    const [x1, y1] = project(54, 18);
    const [x2, y2] = project(-8, 115);
    expect(x2).toBeGreaterThan(x1);
    expect(y2).toBeGreaterThan(y1);
    const [x0] = project(0, 0);
    expect(project(0, 10)[0]).toBeGreaterThan(x0);
  });
  test('latitudes beyond the map are clamped', () => {
    expect(project(89, 0)).toEqual(project(84, 0));
    expect(project(-80, 0)).toEqual(project(-57, 0));
  });
});
