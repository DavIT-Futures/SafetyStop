/** Imports written into the logbook (real SQL): what changes and what must stay. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Db, Sqlite } from './helpers/dbTest';
import { rawDive, squareDive } from './helpers/dives';

jest.mock('expo-sqlite', () => require('./helpers/sqlite'));
jest.mock('@/db/backup', () => ({
  snapshotDatabase: jest.fn(async () => ({ name: 'snap.db' })),
  listBackups: jest.fn(() => []),
  restoreDatabase: jest.fn(async () => undefined),
}));
jest.mock('@/diagnostics', () => ({ diag: jest.fn() }));
jest.mock('@/location', () => ({ getPosition: jest.fn(async () => null) }));
jest.mock('expo-location', () => ({ geocodeAsync: jest.fn(async () => []) }));

type Apply = typeof import('@/import/apply');
let db: Db;
let apply: Apply;
let sqlite: Sqlite;
let snapshot: jest.Mock;

beforeEach(() => {
  jest.resetModules();
  sqlite = require('expo-sqlite');
  db = require('@/db/database');
  apply = require('@/import/apply');
  snapshot = require('@/db/backup').snapshotDatabase;
});

const row = (sql: string, ...p: (string | number | null)[]) => sqlite.rawDatabase().prepare(sql).get(...p) as Record<string, unknown>;

async function logbook() {
  const dev = await db.upsertDevice('GD012345', 'Aqualung i330R');
  const a = (await db.insertDive(dev.id, rawDive(squareDive(), { fingerprint: 'a', datetime: '2024-03-01T09:00:00' })))!;
  const b = (await db.insertDive(dev.id, rawDive(squareDive({ depth: 14, bottomMin: 40 }), { fingerprint: 'b', datetime: '2024-03-01T14:00:00' })))!;
  const c = (await db.insertDive(dev.id, rawDive(squareDive({ depth: 25 }), { fingerprint: 'c', datetime: '2024-03-02T09:00:00' })))!;
  return { dev, a, b, c };
}

describe('applyMatches (Timeline, UDDF, Subsurface)', () => {
  test('backup first; GPS only where missing; site names grouped', async () => {
    const { a, b, c } = await logbook();
    await db.setDiveGps([a], 50, 50, 'manual');
    const fix = (lat: number, siteName?: string) => ({ at: 'x', lat, lon: 10, siteName });
    const r = await apply.applyMatches(
      [
        { diveId: a, datetime: '', fix: fix(1, 'Reef'), minutesOff: 0 },
        { diveId: b, datetime: '', fix: fix(2, 'reef '), minutesOff: 0 },
        { diveId: c, datetime: '', fix: fix(3), minutesOff: 0 },
        { diveId: 999, datetime: '', fix: fix(4), minutesOff: 0 },
      ],
      'uddf',
      false,
    );
    expect(snapshot).toHaveBeenCalledWith(expect.anything(), 'before-import-uddf');
    expect(r).toEqual({ gps: 2, sites: 2 });
    expect(row('SELECT lat FROM dives WHERE id = ?', a).lat).toBe(50);
    expect(row('SELECT lat FROM dives WHERE id = ?', b).lat).toBe(2);
    expect(row('SELECT COUNT(*) AS n FROM sites').n).toBe(1);
    expect(row('SELECT site_id FROM dives WHERE id = ?', a).site_id).toBe(row('SELECT site_id FROM dives WHERE id = ?', b).site_id);
  });

  test('overwrite only when asked', async () => {
    const { a } = await logbook();
    await db.setDiveGps([a], 50, 50, 'manual');
    await apply.applyMatches([{ diveId: a, datetime: '', fix: { at: 'x', lat: 1, lon: 1 }, minutesOff: 0 }], 'timeline', true);
    expect(row('SELECT lat FROM dives WHERE id = ?', a).lat).toBe(1);
  });
});

describe('positions saved on the boat', () => {
  test('matched to dives without GPS within 3 h', async () => {
    const { a, b } = await logbook();
    await db.setDiveGps([b], 9, 9, 'manual');
    await db.addPosition({ at: '2024-03-01T08:00:00', lat: 27.1, lon: 33.8, accuracy: 5 });
    await db.addPosition({ at: '2024-03-01T15:30:00', lat: 27.2, lon: 33.9, accuracy: 5 });
    expect(await apply.applySavedPositions()).toBe(1);
    expect(row('SELECT lat, gps_source FROM dives WHERE id = ?', a)).toEqual({ lat: 27.1, gps_source: 'boat' });
    expect(row('SELECT lat FROM dives WHERE id = ?', b).lat).toBe(9);
  });
  test('nothing saved: nothing to do', async () => {
    await logbook();
    expect(await apply.applySavedPositions()).toBe(0);
  });
});

describe('trips and clock offsets', () => {
  test('tripDiveIds: same computer, gaps up to 3 days', () => {
    const c = (id: number, watch: string, deviceId = 1) => ({ id, deviceId, watch, phone: null, choice: null, durationSec: 1, maxDepth: 1, lat: null, siteId: null, trashed: false });
    const dives = [c(1, '2024-01-01T10:00:00'), c(2, '2024-03-01T10:00:00'), c(3, '2024-03-04T10:00:00'), c(4, '2024-03-02T10:00:00', 2), c(5, '2024-03-09T10:00:00')];
    expect(apply.tripDiveIds(dives, 2)).toEqual([2, 3]);
    expect(apply.tripDiveIds(dives, 4)).toEqual([4]);
    expect(apply.tripDiveIds(dives, 99)).toEqual([]);
  });

  test('tripOffsets: the most common difference, for dives without a phone time', async () => {
    const { a, b, c } = await logbook();
    const m = (diveId: number, offsetMin: number) => ({ dive: {} as never, diveId, watch: '', offsetMin });
    const groups = await apply.tripOffsets([m(a, 120), m(b, 120)]);
    expect(groups).toEqual([{ offsetMin: 120, ids: [c] }]);
    expect(await apply.applyTripOffsets(groups)).toBe(1);
    expect(row('SELECT datetime FROM dives WHERE id = ?', c).datetime).toBe('2024-03-02T11:00:00');
  });

  test('tripOffsets ignores differences of up to 2 minutes', async () => {
    const { a } = await logbook();
    expect(await apply.tripOffsets([{ dive: {} as never, diveId: a, watch: '', offsetMin: 1 }])).toEqual([]);
  });
});

describe('DiveCloud / DiverLog+ import plan', () => {
  const zxuText = readFileSync(join(__dirname, 'fixtures/dive.zxu'), 'utf8');

  test('matches get phone time, GPS, site and memo; manual data stays; missing dives are added', async () => {
    const { parseZxu } = require('@/import/zxu') as typeof import('@/import/zxu');
    const { planDiveCloud } = require('@/import/divecloudPlan') as typeof import('@/import/divecloudPlan');
    const dev = await db.upsertDevice('GD012345', 'Aqualung i330R');
    await db.updateDevice(dev.id, { serial: 209786 });
    // The logbook dive matching the file: 43 min, 27.1 m, computer clock 2 h behind.
    const id = (await db.insertDive(dev.id, rawDive([[0, 0], [300, 22], [1800, 27.1], [2580, 0]], { fingerprint: 'x', datetime: '2023-10-12T16:31:00', durationSec: 2580, maxDepth: 27.1 })))!;
    await db.updateDive(id, { notes: 'Moje notatki' });

    const matched = parseZxu(zxuText, 'a.zxu');
    const missing = parseZxu(zxuText.replace(/20231012183100/g, '20231013090000').replace('ABC-123', 'DEF-456').replace('LOCNAME=[Cyprus caves]', 'LOCNAME=[SS Thistlegorm]').replace('GPS=[29.527761,34.97842]', 'GPS=[0,0]'), 'b.zxu');
    const buddy = { ...parseZxu(zxuText, 'c.zxu'), serial: '5555', at: '2023-11-01T10:00:00', duid: 'B-1' };
    const texts = new Map([
      [matched, zxuText],
      [missing, zxuText],
      [buddy, zxuText],
    ]);
    const plan = planDiveCloud([matched, missing, buddy], await db.listClockDives(), await db.listDevices());
    expect(plan.matches).toHaveLength(1);
    expect(plan.addOwn).toHaveLength(1);
    expect(plan.other.get('5555')).toHaveLength(1);

    const progress: string[] = [];
    const r = await apply.applyDiveCloudPlan(plan, texts, (_d, _t, phase) => progress.push(phase));
    expect(snapshot).toHaveBeenCalledWith(expect.anything(), 'before-import-diverlog');
    expect(r).toMatchObject({ times: 1, gps: 1, sites: 1, addedOwn: 1, addedOther: 1 });
    expect(progress[progress.length - 1]).toBe('Gotowe');

    const d = row('SELECT * FROM dives WHERE id = ?', id);
    expect(d).toMatchObject({ phone_datetime: '2023-10-12T18:31:00', datetime: '2023-10-12T18:31:00', watch_datetime: '2023-10-12T16:31:00', lat: 29.527761, notes: 'Moje notatki' });
    expect(row('SELECT name FROM sites WHERE id = ?', Number(d.site_id)).name).toBe('Cyprus caves');

    // The added own dive has its profile, site and memo.
    const added = row("SELECT * FROM dives WHERE fingerprint = 'zxu:DEF-456'");
    expect(added).toMatchObject({ device_id: dev.id, datetime: '2023-10-13T09:00:00', lat: null });
    expect(String(added.notes)).toContain('Żółw');
    const thistlegorm = row('SELECT * FROM sites WHERE id = ?', Number(added.site_id));
    expect(thistlegorm.name).toBe('SS Thistlegorm');
    // Region says Jordan and the trip was in Aqaba, 200 km away: not sure enough to set GPS by name.
    expect(r.sitesFound).toBe(0);
    expect(thistlegorm.lat).toBeNull();

    // The buddy's computer is separate and hidden by default.
    expect((await db.listDevices()).map((x) => x.serial).sort((p, q) => Number(p) - Number(q))).toEqual([5555, 209786]);
    expect((await db.getStats()).dives).toBe(2);
  });

  test('a site name that surely matches the world catalog gets its GPS (already when the dive is added)', async () => {
    const { parseZxu } = require('@/import/zxu') as typeof import('@/import/zxu');
    const { planDiveCloud } = require('@/import/divecloudPlan') as typeof import('@/import/divecloudPlan');
    const dev = await db.upsertDevice('GD012345', 'Aqualung i330R');
    await db.updateDevice(dev.id, { serial: 209786 });
    const text = zxuText
      .replace('LOCNAME=[Cyprus caves]', 'LOCNAME=[SS Thistlegorm]')
      .replace('GPS=[29.527761,34.97842]', 'GPS=[0,0]')
      .replace('CITY=[Aqaba],STATE/PROVINCE=[Aqaba Governorate],COUNTRY=[Jordan]', 'CITY=[Hurghada],COUNTRY=[Egipt]');
    const z = parseZxu(text, 'a.zxu');
    const r = await apply.applyDiveCloudPlan(planDiveCloud([z], [], await db.listDevices()), new Map([[z, text]]));
    expect(r.addedOwn).toBe(1);
    expect(row("SELECT country, lat FROM sites WHERE name = 'SS Thistlegorm'")).toEqual({ country: 'EG', lat: expect.closeTo(27.81, 1) });
  });

  test('GPS in another country than the file says is dropped; the site comes from the catalog', async () => {
    const { parseZxu } = require('@/import/zxu') as typeof import('@/import/zxu');
    const { planDiveCloud } = require('@/import/divecloudPlan') as typeof import('@/import/divecloudPlan');
    const dev = await db.upsertDevice('GD012345', 'Aqualung i330R');
    await db.updateDevice(dev.id, { serial: 209786 });
    const text = zxuText
      .replace('LOCNAME=[Cyprus caves]', 'LOCNAME=[Yolanda Reef]')
      .replace('GPS=[29.527761,34.97842]', 'GPS=[25.08,-80.45]')
      .replace('CITY=[Aqaba],STATE/PROVINCE=[Aqaba Governorate],COUNTRY=[Jordan]', 'CITY=[Sharm El Sheikh],COUNTRY=[Egypt]');
    const z = parseZxu(text, 'a.zxu');
    await apply.applyDiveCloudPlan(planDiveCloud([z], [], await db.listDevices()), new Map([[z, text]]));
    expect(row('SELECT lat, gps_source FROM dives')).toEqual({ lat: null, gps_source: null });
    expect(row("SELECT country, lat, catalog_id FROM sites WHERE name = 'Yolanda Reef'")).toEqual({ country: 'EG', lat: expect.closeTo(27.72, 1), catalog_id: 'n278086478' });
  });

  test('a site with GPS typed by hand is never moved by the catalog', async () => {
    const { parseZxu } = require('@/import/zxu') as typeof import('@/import/zxu');
    const { planDiveCloud } = require('@/import/divecloudPlan') as typeof import('@/import/divecloudPlan');
    const dev = await db.upsertDevice('GD012345', 'Aqualung i330R');
    await db.updateDevice(dev.id, { serial: 209786 });
    await db.saveSite({ name: 'SS Thistlegorm', region: null, lat: 1.5, lon: 2.5, notes: 'moje' });
    const text = zxuText.replace('LOCNAME=[Cyprus caves]', 'LOCNAME=[SS Thistlegorm]').replace('GPS=[29.527761,34.97842]', 'GPS=[0,0]');
    const z = parseZxu(text, 'a.zxu');
    await apply.applyDiveCloudPlan(planDiveCloud([z], [], await db.listDevices()), new Map([[z, text]]));
    expect(row("SELECT lat, lon, notes FROM sites WHERE name = 'SS Thistlegorm'")).toEqual({ lat: 1.5, lon: 2.5, notes: 'moje' });
  });

  test('empty logbook, two steps (download all, save all): the whole DiveCloud history with profiles, no watch download', async () => {
    const { parseZxu } = require('@/import/zxu') as typeof import('@/import/zxu');
    const { planDiveCloud } = require('@/import/divecloudPlan') as typeof import('@/import/divecloudPlan');
    const p = (n: number) => String(n).padStart(2, '0');
    // Step 1, "Download all": 60 files of my main watch over two years, 4 of my older one.
    const texts = new Map<import('@/import/zxu').ZxuDive, string>();
    for (let i = 0; i < 64; i++) {
      const stamp = `${2023 + (i % 2)}${p(1 + (i % 12))}${p(1 + (i % 28))}${p(8 + (i % 10))}${p(i % 60)}00`;
      let text = zxuText.split('20231012183100').join(stamp).replace('ABC-123', `D-${i}`);
      if (i >= 60) text = text.replace('<PDC_SERIAL>209786</PDC_SERIAL>', '<PDC_SERIAL>5555</PDC_SERIAL>');
      texts.set(parseZxu(text, `${i}.zxu`), text);
    }
    // Step 2, "Save all".
    const plan = planDiveCloud([...texts.keys()], await db.listClockDives(), await db.listDevices());
    expect(plan.ownSerial).toBe('209786');
    const r = await apply.applyDiveCloudPlan(plan, texts);
    expect(snapshot).toHaveBeenCalledWith(expect.anything(), 'before-import-diverlog');
    // A new logbook: every watch of the account is mine (e.g. an old and a new one), all shown.
    expect(r).toMatchObject({ addedOwn: 64, addedOther: 0 });
    expect((await db.getStats()).dives).toBe(64);
    const raws = sqlite.rawDatabase().prepare("SELECT raw FROM dives WHERE device_id = (SELECT id FROM devices WHERE serial = 209786)").all() as { raw: string }[];
    expect(raws).toHaveLength(60);
    for (const x of raws) expect(JSON.parse(x.raw).samples.length).toBeGreaterThan(5);
    // Importing again adds nothing.
    const again = await apply.applyDiveCloudPlan(planDiveCloud([...texts.keys()], await db.listClockDives(), await db.listDevices()), texts);
    expect(again.addedOwn + again.addedOther).toBe(0);
    expect((await db.getStats()).dives).toBe(64);
  });

  test('one button from an empty logbook: map points seen first do not hide the files, files without a serial are saved too', async () => {
    const { parseZxu } = require('@/import/zxu') as typeof import('@/import/zxu');
    const { planDiveCloud, mergeFound, diveKey } = require('@/import/divecloudPlan') as typeof import('@/import/divecloudPlan');
    const { fileInfo } = require('@/import/divecloudSync') as typeof import('@/import/divecloudSync');
    const found = new Map<string, import('@/import/divecloud').DiveCloudDive>();
    const texts = new Map<string, string>();
    for (let i = 0; i < 58; i++) {
      const stamp = `2024${String(1 + (i % 12)).padStart(2, '0')}${String(1 + (i % 28)).padStart(2, '0')}${String(8 + (i % 10)).padStart(2, '0')}${String(i).padStart(2, '0')}00`;
      // Half the files carry no serial inside, only in their name.
      let text = zxuText.split('20231012183100').join(stamp).replace('ABC-123', `D-${i}`);
      if (i % 2) text = text.replace('<PDC_SERIAL>209786</PDC_SERIAL>', '');
      const name = `7168_209786_${stamp}_1.zxu`;
      const z = parseZxu(text, name);
      if (!z.serial) z.serial = fileInfo(name).serial;
      // The activity map reported the same dive first (no profile, GPS only).
      mergeFound(found, [{ at: z.at, durationSec: z.durationSec, maxDepth: z.maxDepth, siteName: 'Mapa', region: null, lat: 10, lon: 20, memo: null, pdcNumber: null, model: null, source: 'json' }]);
      texts.set(diveKey(z), text);
      mergeFound(found, [{ ...z, lat: null, lon: null }]);
    }
    const dives = [...found.values()];
    expect(dives.filter((d) => 'duid' in d)).toHaveLength(58);
    const byDive = new Map(dives.map((d) => [d as import('@/import/zxu').ZxuDive, texts.get(diveKey(d))!]));
    const r = await apply.applyDiveCloudPlan(planDiveCloud(dives, await db.listClockDives(), await db.listDevices()), byDive);
    expect(r.addedOwn).toBe(58);
    expect((await db.getStats()).dives).toBe(58);
    // The map's GPS went along with the file.
    expect(row('SELECT COUNT(*) AS n FROM dives WHERE lat = 10').n).toBe(58);
  });

  test('files with no serial at all (not even in the name) still make a logbook', async () => {
    const { parseZxu } = require('@/import/zxu') as typeof import('@/import/zxu');
    const { planDiveCloud } = require('@/import/divecloudPlan') as typeof import('@/import/divecloudPlan');
    const text = zxuText.replace('<PDC_SERIAL>209786</PDC_SERIAL>', '');
    const z = parseZxu(text, 'x.zxu');
    expect(z.serial).toBeNull();
    const r = await apply.applyDiveCloudPlan(planDiveCloud([z], [], []), new Map([[z, text]]));
    expect(r.addedOwn).toBe(1);
    expect((await db.getStats()).dives).toBe(1);
  });

  test('running the same import twice adds nothing new', async () => {
    const { parseZxu } = require('@/import/zxu') as typeof import('@/import/zxu');
    const { planDiveCloud } = require('@/import/divecloudPlan') as typeof import('@/import/divecloudPlan');
    const dev = await db.upsertDevice('GD012345', 'Aqualung i330R');
    await db.updateDevice(dev.id, { serial: 209786 });
    const z = parseZxu(zxuText, 'a.zxu');
    const run = async () => apply.applyDiveCloudPlan(planDiveCloud([z], await db.listClockDives(), await db.listDevices()), new Map([[z, zxuText]]));
    expect((await run()).addedOwn).toBe(1);
    const second = await run();
    expect(second.addedOwn).toBe(0);
    expect(second.times).toBe(1);
    expect(row('SELECT COUNT(*) AS n FROM dives').n).toBe(1);
  });
});
