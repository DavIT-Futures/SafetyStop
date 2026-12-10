import type { ProfileDive } from '@/db/database';
import { compareDives, duplicatesOf, findDuplicates, profileRmse } from '@/dive/duplicates';

import { profileOf, squareDive } from './helpers/dives';

jest.mock('@/db/database', () => ({}));

let nextId = 1;
function dive(p: Partial<ProfileDive> & { points?: [number, number][] } = {}): ProfileDive {
  const points = p.points ?? squareDive();
  const profile = profileOf(points);
  return {
    id: p.id ?? nextId++,
    deviceId: 1,
    device: 'Aqualung i330R',
    datetime: '2024-05-01T10:00:00',
    durationSec: points[points.length - 1][0],
    maxDepth: Math.max(...points.map((x) => x[1])),
    avgDepth: null,
    tempMin: 26,
    siteName: null,
    lat: null,
    notes: null,
    ...p,
    profile: p.profile ?? profile,
  };
}

describe('profileRmse', () => {
  test('identical profiles: 0', () => {
    const p = profileOf(squareDive());
    expect(profileRmse(p, p)).toBe(0);
  });
  test('a start shifted by one minute is found', () => {
    const p = profileOf(squareDive());
    const shifted = p.map(([t, d]) => [t + 60, d] as [number, number]);
    expect(profileRmse(p, [[0, 0], ...shifted])).toBeLessThan(0.5);
  });
  test('too short or too few points: Infinity', () => {
    expect(profileRmse([[0, 0], [10, 5]], [[0, 0], [10, 5], [20, 0]])).toBe(Infinity);
    expect(profileRmse([[0, 0], [50, 5], [100, 0]], [[0, 0], [50, 5], [100, 0]])).toBe(Infinity);
  });
  test('different shapes give a large error', () => {
    const a = profileOf(squareDive({ depth: 30 }));
    const b = profileOf(squareDive({ depth: 12 }));
    expect(profileRmse(a, b)).toBeGreaterThan(5);
  });
});

describe('compareDives', () => {
  test('a buddy computer recording the same dive is a duplicate', () => {
    const a = dive({ deviceId: 1 });
    const b = dive({ deviceId: 2, datetime: '2024-05-01T10:01:00', tempMin: 25 });
    const pair = compareDives(a, b);
    expect(pair).not.toBeNull();
    expect(pair!.score).toBeGreaterThanOrEqual(80);
    expect(pair!.minutesApart).toBe(1);
  });

  test('a duplicate with a broken clock (years apart) is still found by profile', () => {
    const a = dive({ deviceId: 1 });
    const b = dive({ deviceId: 2, datetime: '2000-01-01T00:00:00' });
    expect(compareDives(a, b)).not.toBeNull();
  });

  test('two different dives on the same computer at different times are not duplicates', () => {
    const a = dive({ deviceId: 1, datetime: '2024-05-01T10:00:00' });
    const b = dive({ deviceId: 1, datetime: '2024-05-01T14:37:00' });
    expect(compareDives(a, b)).toBeNull();
  });

  test('same computer, exactly one hour apart (time zone) and the same profile: duplicate', () => {
    const a = dive({ deviceId: 1, datetime: '2024-05-01T10:00:00' });
    const b = dive({ deviceId: 1, datetime: '2024-05-01T11:00:00' });
    expect(compareDives(a, b)).not.toBeNull();
  });

  test('different depth, duration or temperature rule it out', () => {
    expect(compareDives(dive(), dive({ points: squareDive({ depth: 30 }) }))).toBeNull();
    expect(compareDives(dive(), dive({ points: squareDive({ bottomMin: 50 }) }))).toBeNull();
    expect(compareDives(dive({ tempMin: 26 }), dive({ tempMin: 20 }))).toBeNull();
  });

  test('dives without duration or depth are never paired', () => {
    expect(compareDives(dive({ durationSec: null }), dive())).toBeNull();
    expect(compareDives(dive(), dive({ maxDepth: null }))).toBeNull();
  });

  test('missing profile (imported dive without samples): no pair', () => {
    expect(compareDives(dive({ profile: [] }), dive())).toBeNull();
  });

  test('score stays within 0–100', () => {
    const pair = compareDives(dive(), dive({ deviceId: 2 }));
    expect(pair!.score).toBeLessThanOrEqual(100);
  });
});

describe('findDuplicates', () => {
  test('each dive is in at most one pair, best first', () => {
    const a = dive({ id: 101, deviceId: 1 });
    const b = dive({ id: 102, deviceId: 2 });
    const c = dive({ id: 103, deviceId: 3, datetime: '2024-05-01T10:05:00', tempMin: 24 });
    const pairs = findDuplicates([a, b, c], new Set());
    expect(pairs).toHaveLength(1);
    const ids = pairs.flatMap((p) => [p.a.id, p.b.id]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test('pairs the user marked as different are skipped', () => {
    const a = dive({ id: 201, deviceId: 1 });
    const b = dive({ id: 202, deviceId: 2 });
    expect(findDuplicates([a, b], new Set(['201-202']))).toEqual([]);
    expect(findDuplicates([b, a], new Set())).toHaveLength(1);
  });

  test('a long logbook of distinct dives has no duplicates', () => {
    const dives: ProfileDive[] = [];
    for (let i = 0; i < 40; i++) {
      const day = String(1 + (i % 28)).padStart(2, '0');
      dives.push(dive({ deviceId: 1, datetime: `2024-${String(1 + Math.floor(i / 28)).padStart(2, '0')}-${day}T${String(8 + (i % 3) * 3).padStart(2, '0')}:00:00`, points: squareDive({ depth: 10 + i * 0.7, bottomMin: 20 + (i % 9) * 3 }) }));
    }
    expect(findDuplicates(dives, new Set())).toEqual([]);
  });
});

describe('duplicatesOf (restoring from the trash)', () => {
  test('finds the logbook twin of a trashed dive, ignores itself and different dives', () => {
    const trashed = dive({ id: 301, deviceId: 1 });
    const twin = dive({ id: 302, deviceId: 2, datetime: '2024-05-01T10:02:00' });
    const other = dive({ id: 303, points: [[0, 0], [600, 8], [1200, 8], [1500, 0]], datetime: '2024-06-01T10:00:00' });
    expect(duplicatesOf(trashed, [trashed, twin, other]).map((p) => p.b.id)).toEqual([302]);
    expect(duplicatesOf(trashed, [other])).toEqual([]);
  });
});
