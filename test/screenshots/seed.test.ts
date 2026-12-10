/**
 * Sample logbook for the website screenshots (workflow "Screenshots").
 * Builds the database with the app's own code (migrations, insertDive, saveSite)
 * and writes it to $SEED_OUT. Times are relative to now, so "Nie leć przed" shows.
 *   SEED_OUT=build/seed.db npx jest --roots '<rootDir>/test/screenshots'
 */
import type { RawDive, RawSample } from '@modules/dive-computer';

jest.mock('expo-sqlite', () => require('../../__tests__/helpers/sqlite'));
jest.mock('@/db/backup', () => ({
  snapshotDatabase: jest.fn(async () => ({ name: 'snap.db' })),
  listBackups: jest.fn(() => []),
  restoreDatabase: jest.fn(async () => undefined),
}));
jest.mock('@/diagnostics', () => ({ diag: jest.fn() }));

/** Small deterministic random numbers, so every run gives the same logbook. */
let seed = 42;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

type Plan = { max: number; minutes: number; temp: number; fast?: boolean };

/**
 * A real-looking recreational profile, like a reef or wall dive logged by a
 * wrist computer: fast descent with an overshoot, a jagged bottom that drifts
 * shallower, a saw-tooth ascent along the reef, a wobbly safety stop at ~5 m
 * and a quick final ascent. `fast` adds a couple of too-fast ascent bursts.
 */
function profile(p: Plan): RawSample[] {
  const step = 5;
  const total = p.minutes * 60;
  const out: RawSample[] = [];
  const descent = 60 + rnd() * 60;
  const stopEnd = total - 30 - rnd() * 20;
  const stopStart = stopEnd - (180 + rnd() * 60);
  const shallowFrom = stopStart - (300 + rnd() * 240);
  const deepEnd = descent + (shallowFrom - descent) * (0.25 + rnd() * 0.15);
  // Slow undulations of the reef (a few sines) and a random walk on top.
  const waves = Array.from({ length: 3 }, (_, i) => ({ a: (1.6 - i * 0.45) * (0.6 + rnd() * 0.6), per: (150 + rnd() * 250) / (i + 1), ph: rnd() * 6.3 }));
  const bursts = p.fast ? [shallowFrom * (0.55 + rnd() * 0.1), stopStart - 20] : rnd() < 0.25 ? [stopStart - 20] : [];
  let walk = 0;
  let lift = 0;
  let d = 0;
  let pressure = 200 + Math.round(rnd() * 10);
  for (let t = 0; t <= total; t += step) {
    walk = walk * 0.95 + (rnd() - 0.5) * 0.9;
    const wave = waves.reduce((sum, w) => sum + w.a * Math.sin(t / w.per + w.ph), 0);
    let target: number;
    let up = 7;
    if (t < descent) target = p.max * Math.min(1, t / descent) * 1.02;
    else if (t < deepEnd) target = p.max - Math.abs(wave) * 1.5 - Math.abs(walk) * 1.2 - 0.4;
    else if (t < shallowFrom) {
      // Drifting up along the reef: from the deep part to ~9-12 m.
      const k = (t - deepEnd) / (shallowFrom - deepEnd);
      const top = Math.min(9 + Math.min(3, p.max * 0.1), p.max * 0.6);
      target = p.max * 0.92 - (p.max * 0.92 - top) * Math.pow(k, 0.9) + wave + walk;
    } else if (t < stopStart) {
      const k = (t - shallowFrom) / (stopStart - shallowFrom);
      const from = Math.min(10, p.max * 0.6);
      target = from - (from - 5) * k + wave * 0.6 + walk * 0.6;
    } else if (t < stopEnd) target = 5 + Math.sin(t / 23) * 0.35 + walk * 0.25;
    else {
      target = 0;
      up = 8;
    }
    if (bursts.some((bt) => t >= bt && t < bt + 25)) {
      lift = Math.min(lift + 0.8, 4);
      up = 13;
    }
    if (t < stopStart) target = Math.max(target - lift, 4);
    const maxDown = (20 * step) / 60;
    const maxUp = (up * step) / 60;
    d = target > d ? Math.min(target, d + maxDown) : Math.max(target, d - maxUp);
    d = Math.max(0, Math.min(d, p.max));
    // Wrist movement and swell: small jitter on every sample.
    const depth = t === 0 || d < 0.5 ? d : Math.max(0.3, d + (rnd() - 0.5) * (d > 4 ? 0.45 : 0.2));
    pressure -= (depth / 10 + 1) * 0.14 * (0.9 + rnd() * 0.2);
    out.push({
      t,
      depth: Math.round(depth * 100) / 100,
      temp: Math.round((p.temp + Math.max(0, 6 - depth) * 0.15 + (rnd() - 0.5) * 0.2) * 10) / 10,
      ndl: depth > 6 ? Math.max(0, Math.round(99 - depth * 2.2 - t / 60)) * 60 : undefined,
      pressure0: Math.round(pressure),
    } as RawSample);
  }
  return out;
}

const pad = (n: number) => String(n).padStart(2, '0');
/** Local wall-clock time as the computer stores it (the emulator runs in UTC). */
const iso = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:00`;

let fp = 1000;
function dive(start: Date, plan: Plan, water: 'salt' | 'fresh'): RawDive {
  const samples = profile(plan);
  const depths = samples.map((s) => s.depth ?? 0);
  return {
    fingerprint: (fp++).toString(16).padStart(8, '0'),
    datetime: iso(start),
    durationSec: samples[samples.length - 1].t,
    maxDepth: Math.max(...depths),
    avgDepth: Math.round((depths.reduce((a, b) => a + b, 0) / depths.length) * 10) / 10,
    tempMin: Math.min(...samples.map((s) => s.temp ?? 99)),
    water,
    diveMode: 'oc',
    gasmixes: [{ o2: plan.max > 30 ? 21 : 32, he: 0 }],
    tanks: [{ gasmix: 0, volume: 12, workPressure: 232, beginPressure: samples[0].pressure0 ?? 200, endPressure: samples[samples.length - 1].pressure0 ?? 60 }],
    samples,
    events: [],
  };
}

type SiteDef = { name: string; region: string; cc: string; lat: number; lon: number; temp: number; water: 'salt' | 'fresh'; depth: [number, number] };
const SITES: Record<string, SiteDef> = {
  richelieu: { name: 'Richelieu Rock', region: 'Similan', cc: 'TH', lat: 9.3622, lon: 98.0217, temp: 28, water: 'salt', depth: [18, 30] },
  koh: { name: 'Koh Bon', region: 'Similan', cc: 'TH', lat: 8.8063, lon: 97.7997, temp: 28, water: 'salt', depth: [15, 26] },
  koparki: { name: 'Koparki', region: 'Jaworzno', cc: 'PL', lat: 50.2163, lon: 19.2697, temp: 9, water: 'fresh', depth: [12, 22] },
  zakrzowek: { name: 'Zakrzówek', region: 'Kraków', cc: 'PL', lat: 50.0378, lon: 19.9133, temp: 11, water: 'fresh', depth: [10, 25] },
  hancza: { name: 'Jezioro Hańcza', region: 'Suwalszczyzna', cc: 'PL', lat: 54.2615, lon: 22.812, temp: 7, water: 'fresh', depth: [15, 35] },
  bluehole: { name: 'Blue Hole', region: 'Gozo', cc: 'MT', lat: 36.0533, lon: 14.1887, temp: 22, water: 'salt', depth: [15, 28] },
  faroud: { name: 'Um El Faroud', region: 'Malta', cc: 'MT', lat: 35.8191, lon: 14.4544, temp: 22, water: 'salt', depth: [20, 34] },
  gautsch: { name: 'Baron Gautsch', region: 'Istria', cc: 'HR', lat: 44.9356, lon: 13.7203, temp: 19, water: 'salt', depth: [28, 39] },
  elphinstone: { name: 'Elphinstone', region: 'Marsa Alam', cc: 'EG', lat: 25.3108, lon: 34.8606, temp: 25, water: 'salt', depth: [22, 34] },
  abudabab: { name: 'Abu Dabab', region: 'Marsa Alam', cc: 'EG', lat: 25.336, lon: 34.735, temp: 25, water: 'salt', depth: [8, 16] },
  shaab: { name: 'Shaab Samadai', region: 'Marsa Alam', cc: 'EG', lat: 24.9886, lon: 34.9906, temp: 25, water: 'salt', depth: [10, 20] },
};

const NOTES: Record<string, string> = {
  richelieu: 'Rekin wielorybi przy północnej ścianie! Ok. 6 m, przepłynął dwa razy.',
  gautsch: 'Wrak w świetnej widoczności, ok. 20 m. Weszliśmy do maszynowni.',
  elphinstone: 'Północne plateau, dwa żarłacze białopłetwe w błękicie. Prąd z północy.',
  abudabab: 'Żółw zielony i diugoń przy trawie morskiej.',
};

const DAY = 24 * 3600 * 1000;

test('sample logbook', async () => {
  const db = require('@/db/database') as typeof import('@/db/database');
  const sqlite = require('../../__tests__/helpers/sqlite');
  const dev = await db.upsertDevice('i330R 81234', 'Aqualung i330R');
  const siteIds: Record<string, number> = {};
  for (const [key, s] of Object.entries(SITES)) {
    siteIds[key] = await db.saveSite({ name: s.name, region: s.region, lat: s.lat, lon: s.lon, notes: null, country: s.cc });
  }

  const now = Date.now();
  // Trips: [days ago of the first day, sites per day]
  const trips: [number, string[][]][] = [
    [660, [['richelieu', 'koh'], ['koh', 'richelieu'], ['richelieu']]],
    [560, [['koparki', 'koparki']]],
    [500, [['zakrzowek']]],
    [470, [['hancza', 'hancza']]],
    [430, [['bluehole', 'faroud'], ['faroud', 'bluehole'], ['bluehole']]],
    [330, [['gautsch'], ['gautsch']]],
    [200, [['koparki', 'zakrzowek']]],
    [5, [['abudabab', 'shaab'], ['elphinstone', 'abudabab'], ['shaab', 'elphinstone'], ['elphinstone', 'abudabab']]],
  ];
  let fast = 0;
  for (const [ago, days] of trips) {
    for (let di = 0; di < days.length; di++) {
      const base = new Date(now - (ago - di) * DAY);
      base.setUTCHours(9, 10 + Math.round(rnd() * 30), 0, 0);
      for (let k = 0; k < days[di].length; k++) {
        const key = days[di][k];
        const s = SITES[key];
        const start = new Date(base.getTime() + k * (3 * 3600 + Math.round(rnd() * 1800)) * 1000);
        const max = s.depth[0] + rnd() * (s.depth[1] - s.depth[0]);
        const plan: Plan = { max, minutes: Math.round(Math.min(62, 40 + (40 - max) * 0.6 + rnd() * 8)), temp: s.temp - max / 12, fast: ++fast === 9 };
        const id = await db.insertDive(dev.id, dive(start, plan, s.water));
        await db.updateDive(id!, { siteId: siteIds[key], rating: 3 + Math.round(rnd() * 2), buddy: 'Ania', notes: k === 0 && NOTES[key] ? NOTES[key] : null });
      }
    }
  }
  // Today: two dives, the last one ended about 3 hours ago.
  for (const [hoursAgo, key] of [[7.5, 'elphinstone'], [4, 'abudabab']] as [number, string][]) {
    const s = SITES[key];
    const max = s.depth[0] + rnd() * (s.depth[1] - s.depth[0]);
    const id = await db.insertDive(dev.id, dive(new Date(now - hoursAgo * 3600 * 1000), { max, minutes: 52, temp: s.temp - max / 12 }, s.water));
    await db.updateDive(id!, { siteId: siteIds[key], rating: 5, buddy: 'Ania', notes: key === 'elphinstone' ? 'Południowe plateau, młot w błękicie na 30 m!' : null });
  }

  // The same Thailand dive saved twice (watch clock 1 h off): shows "Potencjalne duplikaty".
  const twin = JSON.parse(sqlite.rawDatabase().prepare('SELECT raw FROM dives WHERE id = 3').get().raw) as RawDive;
  const shifted = new Date(new Date(`${twin.datetime}Z`).getTime() + 3600 * 1000);
  await db.insertDive(dev.id, { ...twin, fingerprint: 'dup00001', datetime: iso(shifted) });
  const out = process.env.SEED_OUT ?? 'build/seed.db';
  require('node:fs').mkdirSync(require('node:path').dirname(out), { recursive: true });
  require('node:fs').rmSync(out, { force: true });
  sqlite.rawDatabase().exec(`VACUUM INTO '${require('node:path').resolve(out)}'`);
  const n = sqlite.rawDatabase().prepare('SELECT COUNT(*) AS n FROM dives').get().n;
  console.log(`seed: ${n} dives -> ${out}`);
  expect(n).toBeGreaterThan(25);
});
