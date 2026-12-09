import { analyzeDive, ascentLimit, distanceKm, profilePoints, surfaceIntervalMin } from '@/dive/analysis';

import { rawDive, squareDive } from './helpers/dives';

describe('ascentLimit', () => {
  test.each([
    [40, 18],
    [18.1, 18],
    [18, 9],
    [5, 9],
    [0, 9],
  ])('at %p m the limit is %p m/min', (depth, limit) => {
    expect(ascentLimit(depth)).toBe(limit);
  });
});

describe('analyzeDive', () => {
  test('a calm dive has no fast ascents and a 3 min safety stop', () => {
    const a = analyzeDive(rawDive(squareDive({ ascent: 9 })));
    expect(a.fastAscents).toEqual([]);
    expect(a.maxAscentRate).toBeGreaterThan(8);
    expect(a.maxAscentRate).toBeLessThanOrEqual(9.5);
    // 3 min at 5 m plus the few seconds passing 6.5 → 3 m on the way up.
    expect(a.safetyStopSec).toBeGreaterThanOrEqual(180);
    expect(a.safetyStopSec).toBeLessThan(260);
  });

  test('ascending at 15 m/min in the last 18 m is a fast ascent', () => {
    const a = analyzeDive(rawDive(squareDive({ depth: 25, ascent: 15 })));
    expect(a.fastAscents.length).toBeGreaterThanOrEqual(1);
    const seg = a.fastAscents[0];
    expect(seg.maxRate).toBeGreaterThan(14);
    expect(seg.depth).toBeLessThanOrEqual(18);
    expect(seg.to).toBeGreaterThanOrEqual(seg.from);
  });

  test('15 m/min below 18 m is allowed (limit 18 m/min there)', () => {
    // 40 → 19 m at 15 m/min, then slow.
    const pts: [number, number][] = [[0, 0], [120, 40], [600, 40]];
    for (let t = 610, d = 40; d > 19; t += 10) {
      d = Math.max(19, d - 2.5);
      pts.push([t, d]);
    }
    const last = pts[pts.length - 1];
    pts.push([last[0] + 600, 5], [last[0] + 800, 5], [last[0] + 840, 0]);
    const a = analyzeDive(rawDive(pts));
    expect(a.fastAscents.filter((s) => s.depth > 18)).toEqual([]);
  });

  test('a single-sample jump (wave, wrist) is smoothed over 10 s', () => {
    const pts = squareDive({ step: 2 });
    // One sample 1 m shallower in the middle of the bottom phase.
    const i = Math.floor(pts.length / 2);
    pts[i] = [pts[i][0], pts[i][1] - 1];
    const a = analyzeDive(rawDive(pts));
    expect(a.fastAscents).toEqual([]);
  });

  test('alarms logged by the computer are collected', () => {
    const dive = rawDive(squareDive(), {
      events: [
        { t: 100, type: 'ascent', code: 3, flags: 0, value: 0 },
        { t: 200, type: 'safetystop', code: 10, flags: 0, value: 0 },
        { t: 300, type: 'ascent', code: 3, flags: 0, value: 0 },
      ],
    });
    expect(analyzeDive(dive).ascentEvents).toHaveLength(2);
  });

  test('copes with no samples, one sample and samples without depth', () => {
    expect(analyzeDive(rawDive([])).maxAscentRate).toBe(0);
    expect(analyzeDive(rawDive([[0, 5]])).fastAscents).toEqual([]);
    const a = analyzeDive(rawDive([], { samples: [{ t: 0, temp: 20 }, { t: 10 }, { t: 20, depth: 3 }] }));
    expect(a.points).toHaveLength(1);
    expect(a.safetyStopSec).toBe(0);
  });

  test('two samples at the same time do not divide by zero', () => {
    const a = analyzeDive(rawDive([[0, 0], [10, 10], [10, 5], [20, 5], [30, 0]]));
    expect(a.rates.every(Number.isFinite)).toBe(true);
  });

  test('profilePoints keeps temperature and skips samples without depth', () => {
    const pts = profilePoints(rawDive([], { samples: [{ t: 0, depth: 1, temp: 25 }, { t: 5, temp: 24 }, { t: 10, depth: 2 }] }));
    expect(pts).toEqual([{ t: 0, depth: 1, temp: 25 }, { t: 10, depth: 2, temp: undefined }]);
  });
});

describe('surfaceIntervalMin', () => {
  test('minutes from the end of the previous dive', () => {
    expect(surfaceIntervalMin({ datetime: '2024-05-01T10:00:00', durationSec: 3600 }, '2024-05-01T12:30:00')).toBe(90);
  });
  test('null without a previous dive, a date, or when dives overlap', () => {
    expect(surfaceIntervalMin(null, '2024-05-01T12:00:00')).toBeNull();
    expect(surfaceIntervalMin({ datetime: null, durationSec: 60 }, '2024-05-01T12:00:00')).toBeNull();
    expect(surfaceIntervalMin({ datetime: '2024-05-01T10:00:00', durationSec: 3600 }, null)).toBeNull();
    expect(surfaceIntervalMin({ datetime: '2024-05-01T10:00:00', durationSec: 3600 }, '2024-05-01T10:30:00')).toBeNull();
    expect(surfaceIntervalMin({ datetime: 'garbage', durationSec: 0 }, '2024-05-01T10:30:00')).toBeNull();
  });
  test('missing duration counts as zero', () => {
    expect(surfaceIntervalMin({ datetime: '2024-05-01T10:00:00', durationSec: null }, '2024-05-01T10:45:00')).toBe(45);
  });
});

describe('distanceKm', () => {
  test('zero for the same point', () => {
    expect(distanceKm({ lat: 54.5, lon: 18.5 }, { lat: 54.5, lon: 18.5 })).toBe(0);
  });
  test('Gdańsk – Warszawa is about 280 km', () => {
    expect(distanceKm({ lat: 54.352, lon: 18.646 }, { lat: 52.23, lon: 21.012 })).toBeCloseTo(284, -1);
  });
  test('one degree of latitude is about 111 km', () => {
    expect(distanceKm({ lat: 0, lon: 0 }, { lat: 1, lon: 0 })).toBeCloseTo(111.2, 0);
  });
  test('across the date line', () => {
    expect(distanceKm({ lat: 0, lon: 179.5 }, { lat: 0, lon: -179.5 })).toBeCloseTo(111.2, 0);
  });
});
