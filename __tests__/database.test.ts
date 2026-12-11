/**
 * The logbook database with the app's real SQL on SQLite: migrations, and the
 * rules that protect what the user typed by hand (GPS, sites, notes, chosen times).
 */
import { migrations, type Db, type Sqlite } from './helpers/dbTest';
import { rawDive, squareDive } from './helpers/dives';

jest.mock('expo-sqlite', () => require('./helpers/sqlite'));
jest.mock('@/db/backup', () => ({
  snapshotDatabase: jest.fn(async () => ({ name: 'snap.db' })),
  listBackups: jest.fn(() => []),
  restoreDatabase: jest.fn(async () => undefined),
}));
jest.mock('@/diagnostics', () => ({ diag: jest.fn() }));

let db: Db;
let sqlite: Sqlite;
let backup: { snapshotDatabase: jest.Mock };

beforeEach(() => {
  jest.resetModules();
  sqlite = require('expo-sqlite');
  db = require('@/db/database');
  backup = require('@/db/backup');
});

const raw = () => sqlite.rawDatabase();
const row = (sql: string, ...p: (string | number | null)[]) => raw().prepare(sql).get(...p) as Record<string, unknown>;
const columns = (table: string) => (raw().prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name).sort();

async function seedDive(fp = 'fp1', extra: Parameters<typeof rawDive>[1] = {}) {
  const dev = await db.upsertDevice('GD012345', 'Aqualung i330R');
  const id = await db.insertDive(dev.id, rawDive(squareDive(), { fingerprint: fp, ...extra }));
  return { dev, id: id! };
}

describe('migrations', () => {
  const MIG = migrations();

  test('a new logbook gets the newest schema without a backup', async () => {
    await db.getDb();
    expect(row('PRAGMA user_version').user_version).toBe(MIG.length);
    expect(columns('dives')).toEqual(expect.arrayContaining(['lat', 'lon', 'had_deco', 'watch_datetime', 'phone_datetime', 'time_choice', 'duplicate_of', 'thumb']));
    expect(columns('devices')).toContain('name');
    expect(backup.snapshotDatabase).not.toHaveBeenCalled();
  });

  test.each(Array.from({ length: MIG.length - 1 }, (_, i) => i + 1))('an old logbook (v%p) is upgraded with a backup first and keeps its data', async (from) => {
    // Build the old schema and put a dive with hand-typed data in it.
    const r = raw();
    for (let i = 0; i < from; i++) r.exec(MIG[i]);
    r.exec(`PRAGMA user_version = ${from}`);
    r.prepare('INSERT INTO devices (ble_name, model) VALUES (?, ?)').run('GD012345', 'Aqualung i330R');
    r.prepare('INSERT INTO sites (name, lat, lon) VALUES (?, ?, ?)').run('Hańcza', 54.26, 22.81);
    const dive = rawDive(squareDive(), { fingerprint: 'old', datetime: '2020-07-01T10:00:00', samples: [{ t: 0, depth: 0 }, { t: 60, depth: 20, deco: { type: 'decostop', time: 60, depth: 3, tts: 5 } }, { t: 120, depth: 0 }] });
    r.prepare('INSERT INTO dives (device_id, fingerprint, datetime, duration_sec, max_depth, site_id, notes, buddy, raw) VALUES (1, ?, ?, 2700, 20, 1, ?, ?, ?)').run('old', '2020-07-01T10:00:00', 'Moje notatki', 'Ania', JSON.stringify(dive));

    await db.getDb();

    expect(backup.snapshotDatabase).toHaveBeenCalledTimes(1);
    expect(backup.snapshotDatabase.mock.calls[0][1]).toBe(`before-v${from + 1}`);
    expect(row('PRAGMA user_version').user_version).toBe(MIG.length);
    const d = row('SELECT * FROM dives WHERE fingerprint = ?', 'old');
    expect(d).toMatchObject({ notes: 'Moje notatki', buddy: 'Ania', site_id: 1, datetime: '2020-07-01T10:00:00', max_depth: 20 });
    // Decompression flag is filled in from the stored profile.
    expect(d.had_deco).toBe(1);
    if (from < 5) expect(d.watch_datetime).toBe('2020-07-01T10:00:00');
    expect(row('SELECT * FROM sites WHERE id = 1')).toMatchObject({ name: 'Hańcza', lat: 54.26, lon: 22.81 });
  });

  test('upgraded and new logbooks end with the same schema', async () => {
    const r = raw();
    r.exec(MIG[0]);
    r.exec('PRAGMA user_version = 1');
    await db.getDb();
    const upgraded = (['dives', 'sites', 'devices', 'meta', 'dive_photos', 'positions', 'dup_dismissed'] as const).map((t) => [t, columns(t)]);

    jest.resetModules();
    const fresh = require('expo-sqlite') as Sqlite;
    const freshDb = require('@/db/database') as Db;
    await freshDb.getDb();
    const cols = (t: string) => (fresh.rawDatabase().prepare(`PRAGMA table_info(${t})`).all() as { name: string }[]).map((c) => c.name).sort();
    expect(upgraded).toEqual(upgraded.map(([t]) => [t, cols(t as string)]));
  });

  test('a logbook that is already current is not touched', async () => {
    const r = raw();
    for (const m of MIG) r.exec(m);
    r.exec(`PRAGMA user_version = ${MIG.length}`);
    await db.getDb();
    expect(backup.snapshotDatabase).not.toHaveBeenCalled();
  });

  test('a failed migration rolls back and does not bump the version', async () => {
    const r = raw();
    for (let i = 0; i < 7; i++) r.exec(MIG[i]);
    r.exec('PRAGMA user_version = 7');
    // Column of migration 8 already there: ALTER TABLE fails.
    r.exec('ALTER TABLE dives ADD COLUMN thumb TEXT');
    await expect(db.getDb()).rejects.toThrow(/duplicate column/i);
    expect(row('PRAGMA user_version').user_version).toBe(7);
  });
});

describe('downloaded dives', () => {
  test('stored once per computer and fingerprint', async () => {
    const { dev, id } = await seedDive('fp1');
    expect(id).toBeGreaterThan(0);
    expect(await db.insertDive(dev.id, rawDive(squareDive(), { fingerprint: 'fp1' }))).toBeNull();
    expect(row('SELECT COUNT(*) AS n FROM dives').n).toBe(1);
  });

  test('summary columns are computed on insert', async () => {
    const { id } = await seedDive('fp1', { tempMin: 24, gasmixes: [{ o2: 32, he: 0 }], events: [{ t: 5, type: 'ascent', code: 3, flags: 0, value: 0 }] });
    const d = row('SELECT * FROM dives WHERE id = ?', id);
    expect(d).toMatchObject({ temp_min: 24, o2: 32, ascent_warnings: 1, fast_ascents: 0, had_deco: 0, datetime: '2024-05-01T10:00:00', watch_datetime: '2024-05-01T10:00:00' });
    expect(String(d.thumb).split(',')).toHaveLength(32);
    expect(JSON.parse(String(d.raw)).fingerprint).toBe('fp1');
  });

  test('hadDeco: a decompression stop or ceiling event', () => {
    expect(db.hadDeco(rawDive([[0, 0]]))).toBe(false);
    expect(db.hadDeco(rawDive([], { samples: [{ t: 0, deco: { type: 'decostop', time: 60, depth: 3, tts: 2 } }] }))).toBe(true);
    expect(db.hadDeco(rawDive([], { samples: [{ t: 0, deco: { type: 'decostop', time: 0, depth: 0, tts: 0 } }] }))).toBe(false);
    expect(db.hadDeco(rawDive([], { samples: [{ t: 0, deco: { type: 'ndl', time: 600, depth: 0, tts: 0 } }] }))).toBe(false);
    expect(db.hadDeco(rawDive([[0, 0]], { events: [{ t: 1, type: 'ceiling', code: 4, flags: 0, value: 0 }] }))).toBe(true);
  });

  test('upsertDevice keeps the user name of a known computer', async () => {
    const d = await db.upsertDevice('GD012345', 'Aqualung i330R');
    await db.renameDevice(d.id, '  Mój i330R ');
    const again = await db.upsertDevice('GD012345', 'Aqualung i330R');
    expect(again.id).toBe(d.id);
    expect(again.name).toBe('Mój i330R');
    await db.renameDevice(d.id, '   ');
    expect((await db.listDevices())[0].name).toBeNull();
  });
});

describe('hand-typed data is never overwritten', () => {
  test('setDiveGps only fills dives without GPS unless forced', async () => {
    const { id } = await seedDive();
    await db.setDiveGps([id], 1, 2, 'manual');
    await db.setDiveGps([id], 3, 4, 'timeline');
    expect(row('SELECT lat, lon, gps_source FROM dives WHERE id = ?', id)).toEqual({ lat: 1, lon: 2, gps_source: 'manual' });
    await db.setDiveGps([id], 3, 4, 'timeline', true);
    expect(row('SELECT lat, lon FROM dives WHERE id = ?', id)).toEqual({ lat: 3, lon: 4 });
    await db.setDiveGps([], 9, 9, 'x');
  });

  test('fillNotesIfEmpty keeps what the user wrote', async () => {
    const { id } = await seedDive();
    await db.fillNotesIfEmpty(id, 'z DiverLog+');
    expect(row('SELECT notes FROM dives WHERE id = ?', id).notes).toBe('z DiverLog+');
    await db.updateDive(id, { notes: 'Moje' });
    await db.fillNotesIfEmpty(id, 'inne');
    expect(row('SELECT notes FROM dives WHERE id = ?', id).notes).toBe('Moje');
    await db.updateDive(id, { notes: '   ' });
    await db.fillNotesIfEmpty(id, 'po spacjach');
    expect(row('SELECT notes FROM dives WHERE id = ?', id).notes).toBe('po spacjach');
  });

  test('setSiteForDay and assignSiteByName skip dives that already have a site', async () => {
    const { dev, id } = await seedDive('a');
    const id2 = (await db.insertDive(dev.id, rawDive(squareDive(), { fingerprint: 'b', datetime: '2024-05-01T14:00:00' })))!;
    const other = await db.saveSite({ name: 'Moje miejsce', region: null, lat: null, lon: null, notes: null });
    await db.updateDive(id, { siteId: other });
    const site = await db.saveSite({ name: 'Ras Mohammed', region: null, lat: 27.7, lon: 34.2, notes: null });
    expect(await db.setSiteForDay('2024-05-01T08:00:00', site)).toBe(1);
    expect(row('SELECT site_id FROM dives WHERE id = ?', id).site_id).toBe(other);
    expect(row('SELECT site_id FROM dives WHERE id = ?', id2).site_id).toBe(site);

    await db.assignSiteByName([id, id2], { name: 'ras mohammed', lat: 0, lon: 0 });
    expect(row('SELECT site_id FROM dives WHERE id = ?', id).site_id).toBe(other);
    // The existing site (same name, any case) is reused and its GPS kept.
    expect(row('SELECT COUNT(*) AS n FROM sites').n).toBe(2);
    expect(row('SELECT lat FROM sites WHERE id = ?', site).lat).toBe(27.7);
  });

  test('tripSiteIds: sites of other dives from the same days, most used first', async () => {
    const { dev, id } = await seedDive('a');
    const d2 = (await db.insertDive(dev.id, rawDive(squareDive(), { fingerprint: 'b', datetime: '2024-05-02T10:00:00' })))!;
    const d3 = (await db.insertDive(dev.id, rawDive(squareDive(), { fingerprint: 'c', datetime: '2024-05-03T10:00:00' })))!;
    const d4 = (await db.insertDive(dev.id, rawDive(squareDive(), { fingerprint: 'd', datetime: '2024-08-01T10:00:00' })))!;
    const a = await db.saveSite({ name: 'A', region: null, lat: null, lon: null, notes: null });
    const b = await db.saveSite({ name: 'B', region: null, lat: null, lon: null, notes: null });
    const far = await db.saveSite({ name: 'Far', region: null, lat: null, lon: null, notes: null });
    await db.updateDive(d2, { siteId: a });
    await db.updateDive(d3, { siteId: b });
    await db.updateDive(d4, { siteId: far });
    await db.updateDive(id, { siteId: b });
    expect(await db.tripSiteIds('2024-05-01T10:00:00', id)).toEqual([a, b]);
  });

  test('assignSiteByName fills GPS of an existing site only when it has none', async () => {
    const { id } = await seedDive();
    const site = await db.saveSite({ name: 'Blue Hole', region: null, lat: null, lon: null, notes: null });
    await db.assignSiteByName([id], { name: 'Blue Hole', lat: 28.57, lon: 34.54 });
    expect(row('SELECT lat, lon FROM sites WHERE id = ?', site)).toEqual({ lat: 28.57, lon: 34.54 });
    await db.assignSiteByName([id], { name: 'Blue Hole', lat: 1, lon: 1 });
    expect(row('SELECT lat FROM sites WHERE id = ?', site).lat).toBe(28.57);
  });

  test('saveSite without country or catalog id keeps the stored ones', async () => {
    const id = await db.adoptCatalogSite({ id: 'n1', name: 'SS Thistlegorm', lat: 27.8, lon: 33.9, cc: 'EG', country: 'Egipt' });
    expect(await db.adoptCatalogSite({ id: 'n1', name: 'X', lat: 0, lon: 0, cc: '', country: null })).toBe(id);
    await db.saveSite({ id, name: 'Thistlegorm', region: 'Egipt', lat: 27.81, lon: 33.92, notes: 'wrak' });
    expect(row('SELECT * FROM sites WHERE id = ?', id)).toMatchObject({ name: 'Thistlegorm', country: 'EG', catalog_id: 'n1', notes: 'wrak' });
  });

  test("phone time is used until the user chooses; the user's choice is kept", async () => {
    const { id } = await seedDive();
    await db.setPhoneTime(id, '2024-05-01T12:00:00', 'diverlog');
    expect(row('SELECT datetime, phone_datetime FROM dives WHERE id = ?', id)).toEqual({ datetime: '2024-05-01T12:00:00', phone_datetime: '2024-05-01T12:00:00' });
    expect((await db.countTimeConflicts()).count).toBe(1);

    await db.chooseDiveTime(id, 'watch');
    expect(row('SELECT datetime FROM dives WHERE id = ?', id).datetime).toBe('2024-05-01T10:00:00');
    expect((await db.countTimeConflicts()).count).toBe(0);

    // A later import must not undo the choice.
    await db.setPhoneTime(id, '2024-05-01T12:05:00', 'diverlog');
    expect(row('SELECT datetime FROM dives WHERE id = ?', id).datetime).toBe('2024-05-01T10:00:00');
    expect(await db.applyClockOffset([id], 120, 'offset')).toBe(0);
    expect(row('SELECT datetime, time_choice FROM dives WHERE id = ?', id)).toEqual({ datetime: '2024-05-01T10:00:00', time_choice: 'watch' });

    await db.chooseDiveTime(id, 'phone');
    expect(row('SELECT datetime FROM dives WHERE id = ?', id).datetime).toBe('2024-05-01T12:05:00');
  });

  test('applyClockOffset shifts the computer time and keeps a near-identical DiverLog+ time', async () => {
    const { dev, id } = await seedDive('a');
    const id2 = (await db.insertDive(dev.id, rawDive(squareDive(), { fingerprint: 'b', datetime: '2024-05-02T09:00:00' })))!;
    await db.setPhoneTime(id2, '2024-05-02T11:01:00', 'diverlog');
    expect(await db.applyClockOffset([id, id2], 120, 'offset')).toBe(2);
    expect(row('SELECT datetime, phone_time_source, time_choice FROM dives WHERE id = ?', id)).toEqual({ datetime: '2024-05-01T12:00:00', phone_time_source: 'offset', time_choice: 'phone' });
    expect(row('SELECT datetime, phone_time_source FROM dives WHERE id = ?', id2)).toEqual({ datetime: '2024-05-02T11:01:00', phone_time_source: 'diverlog' });
  });

  test('applyClockOffset across midnight and month end', async () => {
    const { id } = await seedDive('a', { datetime: '2024-05-31T23:30:00' });
    await db.applyClockOffset([id], 90, 'offset');
    expect(row('SELECT datetime FROM dives WHERE id = ?', id).datetime).toBe('2024-06-01T01:00:00');
  });
});

describe('duplicates', () => {
  test('merging moves what the hidden dive has and keeps what the kept one has', async () => {
    const dev = await db.upsertDevice('GD012345', 'Aqualung i330R');
    const keep = (await db.insertDive(dev.id, rawDive(squareDive(), { fingerprint: 'k' })))!;
    const hide = (await db.insertDive(dev.id, rawDive(squareDive(), { fingerprint: 'h' })))!;
    const site = await db.saveSite({ name: 'S', region: null, lat: null, lon: null, notes: null });
    await db.updateDive(keep, { notes: 'moje', rating: 5 });
    await db.updateDive(hide, { notes: 'inne', buddy: 'Ola', siteId: site, rating: 2, favorite: 1, needsFix: 1 });
    await db.setDiveGps([hide], 10, 20, 'timeline');
    await db.addPhoto({ diveId: hide, uri: 'file://a.jpg', lat: null, lon: null, takenAt: null });

    await db.mergeDuplicate(keep, hide);

    expect(backup.snapshotDatabase).toHaveBeenCalledWith(expect.anything(), 'before-merge');
    expect(row('SELECT notes, rating, buddy, site_id, lat, lon FROM dives WHERE id = ?', keep)).toEqual({ notes: 'moje', rating: 5, buddy: 'Ola', site_id: site, lat: 10, lon: 20 });
    expect(row('SELECT duplicate_of FROM dives WHERE id = ?', hide).duplicate_of).toBe(keep);
    expect((await db.listDives()).map((d) => [d.id, d.favorite, d.needsFix])).toEqual([[keep, true, true]]);
    expect((await db.listPhotos(keep)).map((p) => p.uri)).toEqual(['file://a.jpg']);
    expect((await db.listProfiles()).map((p) => p.id)).toEqual([keep]);
    expect((await db.listHiddenDuplicates()).map((h) => [h.id, h.keepId])).toEqual([[hide, keep]]);

    await db.restoreDuplicate(hide);
    expect(row('SELECT duplicate_of FROM dives WHERE id = ?', hide).duplicate_of).toBeNull();
    expect(await db.listDismissedPairs()).toEqual(new Set([`${keep}-${hide}`]));
  });

  test('listProfiles gives light profiles of at most ~120 points', async () => {
    await seedDive('a', { samples: Array.from({ length: 3000 }, (_, i) => ({ t: i, depth: Math.min(20, i / 10) })) });
    const [p] = await db.listProfiles();
    expect(p.profile.length).toBeLessThanOrEqual(121);
    expect(p.profile[0]).toEqual([0, 0]);
  });
});

describe('deleting and backups', () => {
  test('trashDive makes a backup and only hides the dive', async () => {
    const { id } = await seedDive();
    await db.trashDive(id);
    expect(backup.snapshotDatabase).toHaveBeenCalledWith(expect.anything(), 'before-delete');
    expect(row('SELECT COUNT(*) AS n FROM dives').n).toBe(1);
    expect((await db.listDives()).length).toBe(0);
    expect((await db.getStats()).dives).toBe(0);
    expect(await db.listProfiles()).toEqual([]);
    expect(await db.countTrash()).toBe(1);
    expect((await db.getDive(id))?.deletedAt).toBeTruthy();
  });

  test('a trashed dive is not added again by a new download', async () => {
    const { dev, id } = await seedDive('fp1');
    await db.trashDive(id);
    expect(await db.insertDive(dev.id, rawDive(squareDive(), { fingerprint: 'fp1' }))).toBeNull();
    expect((await db.listDives()).length).toBe(0);
    const clock = await db.listClockDives();
    expect(clock).toEqual([expect.objectContaining({ id, trashed: true })]);
  });

  test('restoreDive brings the dive back with its hidden duplicates, after a backup', async () => {
    const { id } = await seedDive('a');
    const { id: twin } = await seedDive('b');
    await db.mergeDuplicate(id, twin);
    await db.trashDive(id);
    expect(row('SELECT deleted_at FROM dives WHERE id = ?', twin).deleted_at).toBeTruthy();
    expect((await db.listTrash()).map((t) => t.id)).toEqual([id]);
    expect(await db.getTrashProfile(id)).toMatchObject({ id });
    await db.restoreDive(id);
    expect(backup.snapshotDatabase).toHaveBeenCalledWith(expect.anything(), 'before-restore-trash');
    expect((await db.listDives()).map((d) => d.id)).toEqual([id]);
    expect(row('SELECT deleted_at, duplicate_of FROM dives WHERE id = ?', twin)).toEqual({ deleted_at: null, duplicate_of: id });
  });

  test('purgeTrash deletes only dives older than a year, after a backup', async () => {
    const { id: old } = await seedDive('old');
    const { id: fresh } = await seedDive('fresh');
    await db.trashDive(fresh);
    raw().prepare("UPDATE dives SET deleted_at = datetime('now', '-400 days') WHERE id = ?").run(old);
    backup.snapshotDatabase.mockClear();
    expect(await db.purgeTrash()).toBe(1);
    expect(backup.snapshotDatabase).toHaveBeenCalledWith(expect.anything(), 'before-trash-purge');
    expect(row('SELECT COUNT(*) AS n FROM dives WHERE id = ?', old).n).toBe(0);
    expect(await db.countTrash()).toBe(1);
    backup.snapshotDatabase.mockClear();
    expect(await db.purgeTrash()).toBe(0);
    expect(backup.snapshotDatabase).not.toHaveBeenCalled();
  });

  test('deleteDiveForever removes only trashed dives', async () => {
    const { id } = await seedDive();
    await db.deleteDiveForever(id);
    expect(row('SELECT COUNT(*) AS n FROM dives').n).toBe(1);
    await db.trashDive(id);
    await db.deleteDiveForever(id);
    expect(row('SELECT COUNT(*) AS n FROM dives').n).toBe(0);
  });

  test('deleting a site leaves its dives without a site', async () => {
    const { id } = await seedDive();
    const site = await db.saveSite({ name: 'S', region: null, lat: null, lon: null, notes: null });
    await db.updateDive(id, { siteId: site });
    raw().exec('PRAGMA foreign_keys = ON');
    await db.deleteSite(site);
    expect(row('SELECT site_id FROM dives WHERE id = ?', id).site_id).toBeNull();
  });

  test('backupNow never throws', async () => {
    backup.snapshotDatabase.mockRejectedValueOnce(new Error('disk full'));
    await expect(db.backupNow('x')).resolves.toBe(false);
    await expect(db.backupNow('y')).resolves.toBe(true);
  });

  test('dailyBackup only once a day and only with dives', async () => {
    await db.dailyBackup();
    expect(backup.snapshotDatabase).not.toHaveBeenCalled();
    await seedDive();
    await db.dailyBackup();
    expect(backup.snapshotDatabase).toHaveBeenCalledWith(expect.anything(), 'daily');
  });
});

describe('other computers', () => {
  test('a buddy computer is hidden from stats until switched on', async () => {
    const mine = await db.upsertDevice('GD012345', 'Aqualung i330R');
    const buddy = await db.upsertDevice('Perdix', 'Shearwater Perdix');
    await db.insertDive(mine.id, rawDive(squareDive({ depth: 20 }), { fingerprint: 'a' }));
    await db.insertDive(mine.id, rawDive(squareDive({ depth: 22 }), { fingerprint: 'b' }));
    await db.insertDive(buddy.id, rawDive(squareDive({ depth: 40 }), { fingerprint: 'c' }));
    expect((await db.getStats()).dives).toBe(2);
    expect((await db.getStats()).maxDepth).toBe(22);
    await db.setShowOtherComputers(true);
    expect((await db.getStats()).dives).toBe(3);
  });

  test('importedDevice reuses a computer with the same serial', async () => {
    const d = await db.upsertDevice('GD012345', 'Aqualung i330R');
    await db.updateDevice(d.id, { serial: 209786 });
    expect(await db.importedDevice('209786', 'i330R')).toBe(d.id);
    const other = await db.importedDevice('5555', null);
    expect(other).not.toBe(d.id);
    expect((await db.listDevices()).find((x) => x.id === other)).toMatchObject({ imported: true, model: 'Aqualung komputer', serial: 5555 });
  });
});
