import {
  ascentWarnings,
  formatDate,
  formatDateTime,
  formatDepth,
  formatDuration,
  formatHours,
  formatInterval,
  formatMinutes,
  formatTime,
  formatTimestamp,
  minTemperature,
} from '@/dive/summary';

import { rawDive } from './helpers/dives';

describe('formatters (Polish)', () => {
  test('formatDuration', () => {
    expect(formatDuration(undefined)).toBe('–');
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(65)).toBe('1:05');
    expect(formatDuration(3725)).toBe('62:05');
  });
  test('formatDateTime', () => {
    expect(formatDateTime('2024-03-07T09:05:30')).toBe('07.03.2024 09:05');
    expect(formatDateTime(undefined)).toBe('Brak daty');
    expect(formatDateTime('2024-03-07')).toBe('07.03.2024 ');
  });
  test('formatDate and formatTime', () => {
    expect(formatDate('2024-01-03T18:05:00')).toBe('3 sty 2024');
    expect(formatDate('2024-12-31')).toBe('31 gru 2024');
    expect(formatDate(null)).toBe('Brak daty');
    expect(formatTime('2024-01-03T18:05:00')).toBe('18:05');
    expect(formatTime(null)).toBe('');
  });
  test('formatHours', () => {
    expect(formatHours(0)).toBe('0 min');
    expect(formatHours(45 * 60)).toBe('45 min');
    expect(formatHours(12 * 3600 + 40 * 60)).toBe('12 h 40 min');
    expect(formatHours(3600 + 29)).toBe('1 h 0 min');
  });
  test('formatMinutes and formatDepth', () => {
    expect(formatMinutes(null)).toBe('–');
    expect(formatMinutes(undefined)).toBe('–');
    expect(formatMinutes(89)).toBe('1');
    expect(formatMinutes(90)).toBe('2');
    expect(formatDepth(null)).toBe('–');
    expect(formatDepth(18.25)).toBe('18.3');
    expect(formatDepth(0)).toBe('0.0');
  });
  test('formatInterval', () => {
    expect(formatInterval(5)).toBe('5 min');
    expect(formatInterval(85)).toBe('1 h 25 min');
    expect(formatInterval(9 * 60 + 56)).toBe('9 h 56 min');
    expect(formatInterval(29 * 60 + 56)).toBe('30 h');
    expect(formatInterval(47 * 60)).toBe('47 h');
    expect(formatInterval(72 * 60)).toBe('3 dni');
  });
  test('formatTimestamp shows a UTC time in local time', () => {
    // Europe/Warsaw (see jest.config.js): UTC+2 in summer.
    expect(formatTimestamp('2024-07-01T10:00:00Z')).toBe('1 lip 2024, 12:00');
    expect(formatTimestamp('nonsense')).toBe('');
    expect(formatTimestamp(null)).toBe('');
  });
});

describe('dive values', () => {
  test('ascentWarnings counts only ascent alarms', () => {
    const dive = rawDive([[0, 0]], {
      events: [
        { t: 1, type: 'ascent', code: 3, flags: 0, value: 0 },
        { t: 2, type: 'violation', code: 7, flags: 0, value: 0 },
      ],
    });
    expect(ascentWarnings(dive)).toBe(1);
  });
  test('minTemperature prefers the computer summary, else the coldest sample', () => {
    expect(minTemperature(rawDive([], { tempMin: 24, samples: [{ t: 0, temp: 20 }] }))).toBe(24);
    expect(minTemperature(rawDive([], { samples: [{ t: 0, temp: 27 }, { t: 1, temp: 25.5 }, { t: 2 }] }))).toBe(25.5);
    expect(minTemperature(rawDive([], { samples: [{ t: 0, depth: 1 }] }))).toBeUndefined();
  });
  test('minTemperature preserves 0 C summary and ascentWarnings returns 0 without ascent events', () => {
    expect(minTemperature(rawDive([], { tempMin: 0, samples: [{ t: 0, temp: 4 }] }))).toBe(0);
    expect(ascentWarnings(rawDive([[0, 0]], { events: [{ t: 1, type: 'violation', code: 7, flags: 0, value: 0 }] }))).toBe(0);
  });

  test('formatInterval switches cleanly at 10-hour and 48-hour thresholds', () => {
    expect(formatInterval(0)).toBe('0 min');
    expect(formatInterval(10 * 60)).toBe('10 h');
    expect(formatInterval(47 * 60 + 59)).toBe('48 h');
    expect(formatInterval(48 * 60)).toBe('2 dni');
  });
});
