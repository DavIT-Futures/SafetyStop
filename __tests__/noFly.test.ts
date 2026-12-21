import { computeNoFly, formatCountdown, type NoFlyDive } from '@/dive/noFly';

const H = 3600 * 1000;
const at = (wall: string) => Date.parse(wall);
const d = (datetime: string, min = 45, hadDeco = false): NoFlyDive => ({ datetime, durationSec: min * 60, hadDeco });

describe('computeNoFly (DAN surface intervals)', () => {
  test('one no-deco dive: 12 h from its end', () => {
    const nf = computeNoFly([d('2024-05-01T10:00:00')], at('2024-05-01T12:00:00'));
    expect(nf).not.toBeNull();
    expect(nf!.hours).toBe(12);
    expect(nf!.lastDiveEnd).toBe(at('2024-05-01T10:45:00'));
    expect(nf!.until).toBe(at('2024-05-01T22:45:00'));
    expect(nf!.reason).toBe('jedno nurkowanie bez dekompresji');
  });

  test('two dives the same day: 18 h', () => {
    const nf = computeNoFly([d('2024-05-01T09:00:00'), d('2024-05-01T13:00:00')], at('2024-05-01T15:00:00'));
    expect(nf!.hours).toBe(18);
    expect(nf!.reason).toBe('kilka nurkowań');
    expect(nf!.until).toBe(at('2024-05-01T13:45:00') + 18 * H);
  });

  test('dives on consecutive days: 18 h', () => {
    // 30 h apart: not in the same 24 h window, but two dive days.
    const nf = computeNoFly([d('2024-05-01T08:00:00'), d('2024-05-02T14:00:00')], at('2024-05-02T16:00:00'));
    expect(nf!.hours).toBe(18);
    expect(nf!.reason).toBe('nurkowanie kilka dni z rzędu');
  });

  test('a decompression dive: 24 h, even if it was not the last one', () => {
    const nf = computeNoFly([d('2024-05-01T09:00:00', 50, true), d('2024-05-01T14:00:00')], at('2024-05-01T15:00:00'));
    expect(nf!.hours).toBe(24);
    expect(nf!.reason).toBe('nurkowanie z obowiązkową dekompresją');
  });

  test('null once the interval has passed', () => {
    expect(computeNoFly([d('2024-05-01T10:00:00')], at('2024-05-01T22:46:00'))).toBeNull();
    expect(computeNoFly([d('2024-05-01T10:00:00')], at('2024-05-01T22:45:00'))).toBeNull();
  });

  test('ignores dives older than 48 h, without a date, or in the future', () => {
    expect(computeNoFly([d('2024-04-20T10:00:00')], at('2024-05-01T10:00:00'))).toBeNull();
    expect(computeNoFly([{ datetime: null, durationSec: 3000, hadDeco: false }], at('2024-05-01T10:00:00'))).toBeNull();
    // A wrong clock two days ahead must not block flying forever.
    expect(computeNoFly([d('2024-05-03T10:00:00')], at('2024-05-01T10:00:00'))).toBeNull();
    expect(computeNoFly([], Date.now())).toBeNull();
  });

  test('a decompression dive more than 24 h before the last one does not count', () => {
    const nf = computeNoFly([d('2024-05-01T08:00:00', 40, true), d('2024-05-02T12:00:00')], at('2024-05-02T13:00:00'));
    expect(nf!.hours).toBe(18);
  });

  test('missing duration counts as zero', () => {
    const nf = computeNoFly([{ datetime: '2024-05-01T10:00:00', durationSec: null, hadDeco: false }], at('2024-05-01T11:00:00'));
    expect(nf!.until).toBe(at('2024-05-01T22:00:00'));
  });

  test('ignores unparseable datetimes and tolerates small forward clock skew up to 1 h', () => {
    const now = at('2024-05-01T12:00:00');
    const nf = computeNoFly(
      [
        { datetime: 'not-a-date', durationSec: 2700, hadDeco: true },
        d('2024-05-01T11:45:00', 45, false),
      ],
      now
    );
    expect(nf).not.toBeNull();
    expect(nf!.hours).toBe(12);
    expect(nf!.lastDiveEnd).toBe(at('2024-05-01T12:30:00'));
    expect(computeNoFly([d('2024-05-01T12:45:00', 45, false)], now)).toBeNull();
  });
});

describe('formatCountdown', () => {
  test.each([
    [0, '0 min'],
    [-5000, '0 min'],
    [59 * 60000, '59 min'],
    [60 * 60000, '1 h 0 min'],
    [(11 * 60 + 5) * 60000, '11 h 5 min'],
    [29_999, '0 min'],
    [30_000, '1 min'],
  ])('%p ms → %p', (ms, text) => {
    expect(formatCountdown(ms)).toBe(text);
  });
});
