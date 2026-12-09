import { profileThumb, thumbPath } from '@/dive/thumb';

import { rawDive, squareDive } from './helpers/dives';

const parse = (t: string) => t.split(',').map(Number);

describe('profileThumb', () => {
  test('32 values between 0 and 99, deepest point is 99', () => {
    const v = parse(profileThumb(rawDive(squareDive({ depth: 30 }))));
    expect(v).toHaveLength(32);
    expect(Math.max(...v)).toBe(99);
    expect(v.every((x) => Number.isInteger(x) && x >= 0 && x <= 99)).toBe(true);
  });

  test('the shape follows the dive: shallow at both ends, deep in the middle', () => {
    const v = parse(profileThumb(rawDive(squareDive({ depth: 30 }))));
    expect(v[0]).toBeLessThan(99);
    expect(v[15]).toBe(99);
    expect(v[31]).toBeLessThan(30);
  });

  test('sparse logs (one sample per minute, imported files) are interpolated', () => {
    const v = parse(profileThumb(rawDive([[0, 0], [600, 20], [2400, 20], [3000, 0]])));
    expect(v.filter((x) => x === 0).length).toBeLessThanOrEqual(1);
    expect(v[10]).toBe(99);
  });

  test('empty for fewer than two depth samples', () => {
    expect(profileThumb(rawDive([]))).toBe('');
    expect(profileThumb(rawDive([[0, 5]]))).toBe('');
    expect(profileThumb(rawDive([], { samples: [{ t: 0 }, { t: 1, temp: 3 }] }))).toBe('');
  });

  test('a dive that never left the surface does not divide by zero', () => {
    const v = parse(profileThumb(rawDive([[0, 0], [10, 0], [20, 0]])));
    expect(v.every((x) => x === 0)).toBe(true);
  });

  test('all samples at t=0 do not crash', () => {
    expect(parse(profileThumb(rawDive([[0, 1], [0, 2]]))).every(Number.isFinite)).toBe(true);
  });
});

describe('thumbPath', () => {
  test('closed area starting and ending at the surface', () => {
    const p = thumbPath('0,99,50', 100, 40);
    expect(p.startsWith('M0 0.5')).toBe(true);
    expect(p.endsWith('L100 0.5Z')).toBe(true);
    expect(p).toContain('L25.0 0.5');
    expect(p).toContain('L50.0 39.0');
  });
  test('empty for nothing to draw', () => {
    expect(thumbPath('', 100, 40)).toBe('');
    expect(thumbPath('5', 100, 40)).toBe('');
  });
});
