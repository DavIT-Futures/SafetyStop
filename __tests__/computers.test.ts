/**
 * Dives from computers other than the Aqualung i330R, as the native core
 * sends them (see test/native/test_computers.c), through the app's logic.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { RawDive } from '@modules/dive-computer';

import computers from '@/data/computers.json';
import { COMPUTER_COUNT, supportStatus } from '@/data/computers';
import { analyzeDive } from '@/dive/analysis';
import { parseRawDive } from '@/dive/raw';
import { minTemperature } from '@/dive/summary';
import { profileThumb, thumbPath } from '@/dive/thumb';

jest.mock('@/db/database', () => jest.requireActual('@/db/database'));
jest.mock('expo-sqlite', () => require('./helpers/sqlite'));
jest.mock('@/db/backup', () => ({ snapshotDatabase: jest.fn(async () => ({})), listBackups: jest.fn(() => []), restoreDatabase: jest.fn() }));
jest.mock('@/diagnostics', () => ({ diag: jest.fn() }));

const { hadDeco, insertDive, upsertDevice, getDive } = require('@/db/database') as typeof import('@/db/database');

/** Every part of the app that reads a downloaded dive. */
async function throughTheApp(sent: RawDive, label: string) {
  // As the download does: JSON text from the native core → parseRawDive.
  const dive = parseRawDive(JSON.stringify(sent));
  const a = analyzeDive(dive);
  expect(a.rates.every(Number.isFinite)).toBe(true);
  expect(Number.isFinite(a.maxAscentRate)).toBe(true);
  expect(a.safetyStopSec).toBeGreaterThanOrEqual(0);
  const thumb = profileThumb(dive);
  if (thumb) {
    expect(thumb.split(',').map(Number).every((x) => Number.isInteger(x) && x >= 0 && x <= 99)).toBe(true);
    expect(thumbPath(thumb, 60, 20)).not.toContain('NaN');
  }
  const t = minTemperature(dive);
  expect(t === undefined || Number.isFinite(t)).toBe(true);
  hadDeco(dive);
  const dev = await upsertDevice(label, label);
  const id = await insertDive(dev.id, dive);
  expect(id).not.toBeNull();
  const back = await getDive(id!);
  expect(back).not.toBeNull();
  // Values the dive screen formats with toFixed() are numbers or missing, never null.
  for (const k of ['tempSurface', 'tempMin', 'tempMax', 'maxDepth', 'avgDepth', 'atmospheric', 'durationSec'] as const) {
    const v = back!.raw[k];
    expect(v === undefined || Number.isFinite(v)).toBe(true);
  }
}

// Shapes of real dives from other computer families (fields libdivecomputer reports for them).
const FAMILIES: Record<string, RawDive> = {
  'Shearwater Perdix (CCR, deco, setpoint, ppO2)': {
    fingerprint: 'sw1',
    datetime: '2024-06-01T09:12:00',
    utcOffsetSec: 7200,
    durationSec: 4200,
    maxDepth: 45.2,
    avgDepth: 21.3,
    diveMode: 'ccr',
    decoModel: { type: 'buhlmann', conservatism: 0, gfLow: 30, gfHigh: 70 },
    gasmixes: [
      { o2: 10, he: 50 },
      { o2: 50, he: 0 },
    ],
    tanks: [],
    samples: [
      { t: 0, depth: 0, temp: 18, ppo2: 0.7, gasmix: 0, ...({ setpoint: 0.7 } as object) },
      { t: 10, depth: 3.1, temp: 18, ppo2: 0.7 },
      { t: 600, depth: 45.2, temp: 9, ppo2: 1.3, cns: 12, deco: { type: 'decostop', time: 60, depth: 9, tts: 25 } },
      { t: 2400, depth: 21, gasmix: 1, deco: { type: 'decostop', time: 120, depth: 6, tts: 15 } },
      { t: 3600, depth: 6, deco: { type: 'decostop', time: 300, depth: 6, tts: 8 } },
      { t: 4200, depth: 0, deco: { type: 'ndl', time: 99, depth: 0, tts: 0 } },
    ],
    events: [{ t: 2400, type: 'gaschange2', code: 25, flags: 0, value: 50 }],
  },
  'Suunto EON Steel (air integration, two tanks)': {
    fingerprint: 'su1',
    datetime: '2024-06-02T10:00:00',
    durationSec: 3000,
    maxDepth: 24.5,
    water: 'salt',
    waterDensity: 1025,
    atmospheric: 1.013,
    gasmixes: [{ o2: 32, he: 0 }],
    tanks: [
      { gasmix: 0, volume: 12, workPressure: 232, beginPressure: 210, endPressure: 60 },
      { volume: 0, workPressure: 0, beginPressure: 0, endPressure: 0 },
    ],
    samples: Array.from({ length: 301 }, (_, i) => ({ t: i * 10, depth: Math.max(0, Math.min(24.5, i * 0.5, (300 - i) * 0.4)), pressure0: 210 - i * 0.5, temp: 24 })),
    events: [{ t: 60, type: 'bookmark', code: 8, flags: 0, value: 0 }],
  },
  'Mares Smart Apnea (freedive, 0.25 s samples)': {
    fingerprint: 'ma1',
    datetime: '2024-06-03T11:00:00',
    durationSec: 95,
    maxDepth: 31,
    diveMode: 'freedive',
    gasmixes: [],
    tanks: [],
    samples: Array.from({ length: 381 }, (_, i) => ({ t: i * 0.25, depth: Math.max(0, 31 - Math.abs(i * 0.25 - 47.5) * 0.65) })),
    events: [],
  },
  'Scubapro G2 (gauge mode, heartbeat, bearing)': {
    fingerprint: 'g2',
    datetime: '2024-06-04T08:00:00',
    durationSec: 1800,
    maxDepth: 8,
    diveMode: 'gauge',
    gasmixes: [{ o2: 21, he: 0 }],
    tanks: [],
    samples: [
      { t: 0, depth: 0, bearing: 270, ...({ heartbeat: 80 } as object) },
      { t: 900, depth: 8, bearing: 90 },
      { t: 1800, depth: 0 },
    ],
    events: [],
  },
  'Ratio iX3M (no date, only depth summary)': {
    fingerprint: 'ra1',
    maxDepth: 12,
    gasmixes: [],
    tanks: [],
    samples: [],
    events: [],
  },
  'Garbage from a broken record (nulls where numbers were NaN)': {
    fingerprint: 'nul',
    datetime: '2000-00-00T00:00:00',
    durationSec: 0,
    maxDepth: null as unknown as number,
    tempMin: null as unknown as number,
    gasmixes: [{ o2: null as unknown as number, he: 0 }],
    tanks: [],
    samples: [
      { t: 0, depth: null as unknown as number },
      { t: 0, depth: 5 },
      { t: 0, depth: 3 },
    ],
    events: [{ t: 0, type: 'unknown', code: 999, flags: 0, value: 0 }],
  },
};

describe('dives from other computer families', () => {
  test.each(Object.entries(FAMILIES))('%s goes through analysis, thumbnail and the logbook', async (label, dive) => {
    await throughTheApp(dive, label);
  });

  test('deco stops are recognised for the no-fly rule', () => {
    expect(hadDeco(FAMILIES['Shearwater Perdix (CCR, deco, setpoint, ppO2)'])).toBe(true);
    expect(hadDeco(FAMILIES['Suunto EON Steel (air integration, two tanks)'])).toBe(false);
  });

  test('a fast free-dive ascent is reported (no false alarm from 0.25 s samples jitter)', () => {
    const a = analyzeDive(FAMILIES['Mares Smart Apnea (freedive, 0.25 s samples)']);
    expect(a.maxAscentRate).toBeGreaterThan(30);
  });
});

// Dives the native test produced from every parser (random records): run with
// SS_JSON_OUT=build/native-json ./build/computers/test_computers first.
const NATIVE_DIR = join(__dirname, '../build/native-json');
const nativeFiles = existsSync(NATIVE_DIR) ? readdirSync(NATIVE_DIR).filter((f) => f.endsWith('.json')) : [];
const describeNative = nativeFiles.length ? describe : describe.skip;

describeNative(`native parser output (${nativeFiles.length} dives)`, () => {
  test.each(nativeFiles)('%s', async (file) => {
    const { computer, dive } = JSON.parse(readFileSync(join(NATIVE_DIR, file), 'utf8')) as { computer: string; dive: RawDive };
    expect(dive.fingerprint).toBe('deadbeef');
    expect(Array.isArray(dive.samples)).toBe(true);
    expect(Array.isArray(dive.events)).toBe(true);
    expect(Array.isArray(dive.gasmixes)).toBe(true);
    await throughTheApp({ ...dive, fingerprint: file }, computer);
  });
});

describe('supported computers list', () => {
  type Model = { name: string; status: string };
  const models = (computers.vendors as { vendor: string; models: Model[] }[]).flatMap((v) => v.models.map((m) => ({ vendor: v.vendor, ...m })));

  test('count matches the list', () => {
    expect(COMPUTER_COUNT).toBe(models.length);
    expect(models.length).toBeGreaterThanOrEqual(100);
  });
  test('the i330R is tested, other Pelagic models expected', () => {
    expect(supportStatus('Aqualung i330R')).toBe('tested');
    expect(supportStatus('Aqualung i770R')).toBe('expected');
    expect(supportStatus('Apeks DSX')).toBe('expected');
  });
  test('Cressi and OSTC cannot download over the app bridge yet', () => {
    expect(models.filter((m) => m.vendor === 'Cressi').every((m) => m.status === 'unsupported')).toBe(true);
    expect(models.filter((m) => m.vendor === 'Heinrichs Weikamp').every((m) => m.status === 'unsupported')).toBe(true);
    expect(supportStatus('Cressi Cartesio')).toBe('unsupported');
  });
  test('unknown models are experimental; statuses are valid; no duplicates', () => {
    expect(supportStatus('Nowy Zegarek 3000')).toBe('experimental');
    expect(models.filter((m) => !['tested', 'expected', 'experimental', 'unsupported'].includes(m.status))).toEqual([]);
    const names = models.map((m) => `${m.vendor} ${m.name}`);
    expect(new Set(names).size).toBe(names.length);
  });
});
