import type { File as FsFile } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';

import type { RawDive } from '@modules/dive-computer';

import { analyzeDive } from '@/dive/analysis';
import { parseRawDive } from '@/dive/raw';
import { minTemperature } from '@/dive/summary';
import { profileThumb } from '@/dive/thumb';
import { diag } from '@/diagnostics';

import { listBackups, restoreDatabase, snapshotDatabase } from './backup';
import { notifyDataChanged } from './store';

/* ------------------------------------------------------------------------ */
/* Types                                                                    */
/* ------------------------------------------------------------------------ */

export type Device = {
  id: number;
  bleName: string;
  model: string;
  serial: number | null;
  firmware: number | null;
  lastSync: string | null;
  /** Fingerprint of the newest downloaded dive: next download stops there. */
  fingerprint: string | null;
  /** The user's own name for the computer ("Mój i330R", "Zegarek Ani"). */
  name: string | null;
  /** Imported from DiverLog+ files only: not connected over Bluetooth. */
  imported: boolean;
};

/** How a dive computer is shown: the user's name, else model and serial number. */
export function deviceLabel(d: { name?: string | null; model?: string | null; serial?: number | null }): string {
  if (d.name?.trim()) return d.name.trim();
  return `${(d.model ?? 'komputer').replace(/^Aqualung /, '')}${d.serial ? ` ${d.serial}` : ''}`;
}

export type Site = {
  id: number;
  name: string;
  region: string | null;
  country: string | null;
  catalogId: string | null;
  lat: number | null;
  lon: number | null;
  notes: string | null;
  diveCount: number;
  lastDive: string | null;
  /** Shared with everyone as a community site: 1 yes, 0 no, null not decided. */
  share: number | null;
  communityId: string | null;
};

export type DiveSummary = {
  id: number;
  number: number;
  datetime: string | null;
  durationSec: number | null;
  maxDepth: number | null;
  avgDepth: number | null;
  tempMin: number | null;
  o2: number | null;
  ascentWarnings: number;
  fastAscents: number;
  maxAscentRate: number | null;
  siteId: number | null;
  siteName: string | null;
  rating: number | null;
  /** Marked with a heart. */
  favorite: boolean;
  /** Marked „do poprawy” (something in the dive to fix). */
  needsFix: boolean;
  /** Phone time differs from the computer's and the user has not chosen which is right. */
  timeConflict: boolean;
  /** The dive or its site has a position. */
  hasGps: boolean;
  deviceId: number | null;
  /** Set when the dive comes from a computer other than the main one. */
  otherComputer: string | null;
  /** Profile shape for the list (see dive/thumb), '' when the dive has no samples. */
  thumb: string | null;
  siteCountry: string | null;
  siteRegion: string | null;
  lat: number | null;
  lon: number | null;
  siteLat: number | null;
  siteLon: number | null;
};

export type DiveDetail = DiveSummary & {
  lat: number | null;
  lon: number | null;
  /** 'phone' = phone position at download time, 'manual', 'site'. */
  gpsSource: string | null;
  siteLat: number | null;
  siteLon: number | null;
  deviceId: number | null;
  deviceModel: string | null;
  fingerprint: string;
  buddy: string | null;
  notes: string | null;
  raw: RawDive;
  /** Time from the dive computer's clock, as downloaded. */
  watchDatetime: string | null;
  /** Local time according to the phone (DiverLog+ import or an applied clock difference). */
  phoneDatetime: string | null;
  phoneTimeSource: string | null;
  /** Which time the user confirmed: 'watch' | 'phone'; null = not decided. */
  timeChoice: 'watch' | 'phone' | null;
  /** In the trash since (UTC), or null. */
  deletedAt: string | null;
};

export type LogbookStats = {
  dives: number;
  totalSec: number;
  maxDepth: number | null;
  minTemp: number | null;
  lastDive: string | null;
};

/* ------------------------------------------------------------------------ */
/* Connection and migrations                                                */
/* ------------------------------------------------------------------------ */

let db: SQLite.SQLiteDatabase | null = null;
let ready: Promise<SQLite.SQLiteDatabase> | null = null;

const MIGRATIONS: string[] = [
  // 1: initial schema
  `
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY NOT NULL, value TEXT);
  CREATE TABLE IF NOT EXISTS devices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ble_name TEXT NOT NULL UNIQUE,
    model TEXT NOT NULL,
    serial INTEGER,
    firmware INTEGER,
    last_sync TEXT,
    fingerprint TEXT
  );
  CREATE TABLE IF NOT EXISTS sites (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    region TEXT,
    lat REAL,
    lon REAL,
    notes TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS dives (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    device_id INTEGER REFERENCES devices(id) ON DELETE SET NULL,
    fingerprint TEXT NOT NULL,
    datetime TEXT,
    duration_sec INTEGER,
    max_depth REAL,
    avg_depth REAL,
    temp_min REAL,
    o2 REAL,
    ascent_warnings INTEGER NOT NULL DEFAULT 0,
    fast_ascents INTEGER NOT NULL DEFAULT 0,
    max_ascent_rate REAL,
    site_id INTEGER REFERENCES sites(id) ON DELETE SET NULL,
    buddy TEXT,
    notes TEXT,
    rating INTEGER,
    raw TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (device_id, fingerprint)
  );
  CREATE INDEX IF NOT EXISTS dives_datetime ON dives (datetime);
  CREATE INDEX IF NOT EXISTS dives_site ON dives (site_id);
  `,
  // 2: GPS of dives, catalog link of sites
  `
  ALTER TABLE dives ADD COLUMN lat REAL;
  ALTER TABLE dives ADD COLUMN lon REAL;
  ALTER TABLE dives ADD COLUMN gps_source TEXT;
  ALTER TABLE sites ADD COLUMN country TEXT;
  ALTER TABLE sites ADD COLUMN catalog_id TEXT;
  CREATE INDEX IF NOT EXISTS sites_catalog ON sites (catalog_id);
  `,
  // 3: decompression flag (for no-fly), photos
  `
  ALTER TABLE dives ADD COLUMN had_deco INTEGER;
  CREATE TABLE IF NOT EXISTS dive_photos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dive_id INTEGER NOT NULL REFERENCES dives(id) ON DELETE CASCADE,
    uri TEXT NOT NULL,
    lat REAL,
    lon REAL,
    taken_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS dive_photos_dive ON dive_photos (dive_id);
  `,
  // 4: positions saved on the boat ("Zapisz pozycję"), matched to dives by time
  `
  CREATE TABLE IF NOT EXISTS positions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    accuracy REAL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS positions_at ON positions (at);
  `,
  // 5: two times per dive: the computer's clock and the phone's (e.g. from DiverLog+)
  `
  ALTER TABLE dives ADD COLUMN watch_datetime TEXT;
  ALTER TABLE dives ADD COLUMN phone_datetime TEXT;
  ALTER TABLE dives ADD COLUMN phone_time_source TEXT;
  ALTER TABLE dives ADD COLUMN time_choice TEXT;
  UPDATE dives SET watch_datetime = datetime;
  `,
  // 6: duplicates (the same dive recorded twice or by another computer)
  `
  ALTER TABLE dives ADD COLUMN duplicate_of INTEGER REFERENCES dives(id) ON DELETE SET NULL;
  CREATE TABLE IF NOT EXISTS dup_dismissed (a INTEGER NOT NULL, b INTEGER NOT NULL, PRIMARY KEY (a, b));
  `,
  // 7: the user's own name for a dive computer
  `
  ALTER TABLE devices ADD COLUMN name TEXT;
  `,
  // 8: small profile shape for the logbook list (filled in from raw in the background)
  `
  ALTER TABLE dives ADD COLUMN thumb TEXT;
  `,
  // 9: community sites: sharing my sites with everyone, and a local copy of everyone's
  `
  ALTER TABLE sites ADD COLUMN share INTEGER;
  ALTER TABLE sites ADD COLUMN community_key TEXT;
  ALTER TABLE sites ADD COLUMN community_id TEXT;
  ALTER TABLE sites ADD COLUMN community_hash TEXT;
  CREATE TABLE IF NOT EXISTS community_sites (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    region TEXT,
    cc TEXT,
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    status TEXT,
    updated_at TEXT
  );
  CREATE TABLE IF NOT EXISTS community_unpublish (community_key TEXT PRIMARY KEY NOT NULL);
  `,
  // 10: trash: a deleted dive stays (hidden) for a year and can be restored
  `
  ALTER TABLE dives ADD COLUMN deleted_at TEXT;
  CREATE INDEX IF NOT EXISTS dives_deleted ON dives (deleted_at);
  `,
  // 11: marks set by hand: a favourite dive (heart) and „do poprawy” (something to fix)
  `
  ALTER TABLE dives ADD COLUMN favorite INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE dives ADD COLUMN needs_fix INTEGER NOT NULL DEFAULT 0;
  `,
];

/** True if the computer reported a mandatory decompression stop during the dive. */
export function hadDeco(dive: RawDive): boolean {
  return (
    dive.samples.some((s) => s.deco?.type === 'decostop' && (s.deco.depth ?? 0) > 0) ||
    dive.events.some((e) => e.type === 'decostop' || e.type === 'ceiling')
  );
}

async function backfillDeco(conn: SQLite.SQLiteDatabase) {
  const rows = await conn.getAllAsync<{ id: number; raw: string }>('SELECT id, raw FROM dives WHERE had_deco IS NULL');
  for (const r of rows) {
    try {
      await conn.runAsync('UPDATE dives SET had_deco = ? WHERE id = ?', hadDeco(parseRawDive(r.raw)) ? 1 : 0, r.id);
    } catch {
      // Unreadable raw data: leave it unknown.
    }
  }
}

let thumbsRunning = false;

/** Fills in list thumbnails of dives that have none (after the migration or a restore of an old backup). */
async function backfillThumbs(): Promise<void> {
  if (thumbsRunning) return;
  thumbsRunning = true;
  try {
    const conn = await getDb();
    const ids = await conn.getAllAsync<{ id: number }>('SELECT id FROM dives WHERE thumb IS NULL');
    for (let i = 0; i < ids.length; i += 50) {
      const chunk = ids.slice(i, i + 50).map((r) => r.id);
      const rows = await conn.getAllAsync<{ id: number; raw: string }>(`SELECT id, raw FROM dives WHERE id IN (${chunk.map(() => '?').join(',')})`, ...chunk);
      for (const r of rows) {
        let thumb = '';
        try {
          thumb = profileThumb(parseRawDive(r.raw));
        } catch {
          // Unreadable raw data: no thumbnail.
        }
        await conn.runAsync('UPDATE dives SET thumb = ? WHERE id = ?', thumb, r.id);
      }
    }
    if (ids.length) notifyDataChanged();
  } catch (e) {
    diag('DB', `Thumbnails failed: ${(e as Error).message}`);
  } finally {
    thumbsRunning = false;
  }
}

export function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!ready) {
    ready = (async () => {
      const conn = await SQLite.openDatabaseAsync('safetystop.db');
      await conn.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
      const row = await conn.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
      let current = row?.user_version ?? 0;
      if (current > 0 && current < MIGRATIONS.length) {
        // Snapshot before changing the schema of an existing logbook.
        await snapshotDatabase(conn, `before-v${current + 1}`).catch((e: Error) => diag('BACKUP', `Pre-migration backup failed: ${e.message}`));
      }
      while (current < MIGRATIONS.length) {
        await conn.withTransactionAsync(async () => {
          await conn.execAsync(MIGRATIONS[current]);
        });
        current++;
        await conn.execAsync(`PRAGMA user_version = ${current}`);
      }
      await backfillDeco(conn);
      db = conn;
      return conn;
    })();
  }
  return ready;
}

/* ------------------------------------------------------------------------ */
/* Meta (settings, last sync report)                                        */
/* ------------------------------------------------------------------------ */

export async function getMeta(key: string): Promise<string | null> {
  const conn = await getDb();
  const row = await conn.getFirstAsync<{ value: string | null }>('SELECT value FROM meta WHERE key = ?', key);
  return row?.value ?? null;
}

export async function setMeta(key: string, value: string | null): Promise<void> {
  const conn = await getDb();
  await conn.runAsync('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);
  notifyDataChanged();
}

/* ------------------------------------------------------------------------ */
/* Devices                                                                  */
/* ------------------------------------------------------------------------ */

type DeviceRow = {
  id: number;
  ble_name: string;
  model: string;
  serial: number | null;
  firmware: number | null;
  last_sync: string | null;
  fingerprint: string | null;
  name: string | null;
};

const toDevice = (r: DeviceRow): Device => ({
  id: r.id,
  bleName: r.ble_name,
  model: r.model,
  serial: r.serial,
  firmware: r.firmware,
  lastSync: r.last_sync,
  fingerprint: r.fingerprint,
  name: r.name ?? null,
  imported: r.ble_name.startsWith('DiveCloud '),
});

export async function renameDevice(id: number, name: string | null): Promise<void> {
  const conn = await getDb();
  await conn.runAsync('UPDATE devices SET name = ? WHERE id = ?', name?.trim() || null, id);
  notifyDataChanged();
}

export async function listDevices(): Promise<Device[]> {
  const conn = await getDb();
  const rows = await conn.getAllAsync<DeviceRow>('SELECT * FROM devices ORDER BY last_sync DESC NULLS LAST, id DESC');
  return rows.map(toDevice);
}

export async function upsertDevice(bleName: string, model: string): Promise<Device> {
  const conn = await getDb();
  await conn.runAsync(
    'INSERT INTO devices (ble_name, model) VALUES (?, ?) ON CONFLICT(ble_name) DO UPDATE SET model = excluded.model',
    bleName,
    model,
  );
  const row = await conn.getFirstAsync<DeviceRow>('SELECT * FROM devices WHERE ble_name = ?', bleName);
  return toDevice(row!);
}

export async function updateDevice(
  id: number,
  fields: Partial<Pick<Device, 'serial' | 'firmware' | 'lastSync' | 'fingerprint'>>,
): Promise<void> {
  const conn = await getDb();
  const map: Record<string, string> = { serial: 'serial', firmware: 'firmware', lastSync: 'last_sync', fingerprint: 'fingerprint' };
  const keys = Object.keys(fields) as (keyof typeof fields)[];
  if (!keys.length) return;
  const sets = keys.map((k) => `${map[k]} = ?`).join(', ');
  await conn.runAsync(`UPDATE devices SET ${sets} WHERE id = ?`, ...keys.map((k) => fields[k] ?? null), id);
  notifyDataChanged();
}

/* ------------------------------------------------------------------------ */
/* Dives                                                                    */
/* ------------------------------------------------------------------------ */

/** Saves a downloaded dive. Returns its id if it was new, null if already stored. */
export async function insertDive(deviceId: number, dive: RawDive): Promise<number | null> {
  const conn = await getDb();
  const analysis = analyzeDive(dive);
  const o2 = dive.gasmixes[0]?.o2 ?? null;
  const result = await conn.runAsync(
    `INSERT OR IGNORE INTO dives
      (device_id, fingerprint, datetime, watch_datetime, duration_sec, max_depth, avg_depth, temp_min, o2,
       ascent_warnings, fast_ascents, max_ascent_rate, had_deco, thumb, raw)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    deviceId,
    dive.fingerprint,
    dive.datetime ?? null,
    dive.datetime ?? null,
    dive.durationSec ?? null,
    dive.maxDepth ?? null,
    dive.avgDepth ?? null,
    minTemperature(dive) ?? null,
    o2,
    analysis.ascentEvents.length,
    analysis.fastAscents.length,
    Number.isFinite(analysis.maxAscentRate) ? analysis.maxAscentRate : null,
    hadDeco(dive) ? 1 : 0,
    profileThumb(dive),
    JSON.stringify(dive),
  );
  return result.changes > 0 ? result.lastInsertRowId : null;
}

/** Sets the GPS position of dives (only where none is stored yet, unless forced). */
export async function setDiveGps(ids: number[], lat: number, lon: number, source: string, force = false): Promise<void> {
  if (!ids.length) return;
  const conn = await getDb();
  const marks = ids.map(() => '?').join(',');
  await conn.runAsync(
    `UPDATE dives SET lat = ?, lon = ?, gps_source = ? WHERE id IN (${marks})${force ? '' : ' AND lat IS NULL'}`,
    lat,
    lon,
    source,
    ...ids,
  );
  notifyDataChanged();
}

/** Dives with a position (own GPS or their site's) for the map. */
export async function listDivePoints(): Promise<{ id: number; lat: number; lon: number; datetime: string | null; site: string | null }[]> {
  const conn = await getDb();
  return conn.getAllAsync(
    `SELECT d.id, d.lat, d.lon, d.datetime, s.name AS site
     FROM dives d LEFT JOIN sites s ON s.id = d.site_id
     WHERE d.lat IS NOT NULL AND d.site_id IS NULL AND d.deleted_at IS NULL`,
  );
}

/** Visible dives for the full dive map: with their site or own GPS, newest first. */
export async function listMapDives(): Promise<{ id: number; siteId: number | null; lat: number | null; lon: number | null; datetime: string | null; maxDepth: number | null }[]> {
  const conn = await getDb();
  return conn.getAllAsync(
    `SELECT d.id, d.site_id AS siteId, d.lat, d.lon, d.datetime, d.max_depth AS maxDepth FROM dives d
     WHERE (d.site_id IS NOT NULL OR d.lat IS NOT NULL) AND ${visibleSql(await getVisibility())}
     ORDER BY d.datetime DESC`,
  );
}

/* ------------------------------------------------------------------------ */
/* Which dives count: the main computer, others behind a switch             */
/* ------------------------------------------------------------------------ */

export type Visibility = { showOthers: boolean; mainId: number | null };

/** The main dive computer is the one with the most dives. */
export async function getVisibility(): Promise<Visibility> {
  const conn = await getDb();
  const main = await conn.getFirstAsync<{ device_id: number | null }>(
    'SELECT device_id FROM dives WHERE device_id IS NOT NULL AND duplicate_of IS NULL AND deleted_at IS NULL GROUP BY device_id ORDER BY COUNT(*) DESC LIMIT 1',
  );
  const show = await conn.getFirstAsync<{ value: string }>("SELECT value FROM meta WHERE key = 'showOtherComputers'");
  return { showOthers: show?.value === '1', mainId: main?.device_id ?? null };
}

/** SQL condition for dives shown in the logbook and counted in statistics (not in the trash, not hidden duplicates). */
const visibleSql = (v: Visibility, alias = 'd') =>
  `${alias}.deleted_at IS NULL AND ${alias}.duplicate_of IS NULL` +
  (v.showOthers || v.mainId === null ? '' : ` AND (${alias}.device_id IS NULL OR ${alias}.device_id = ${Number(v.mainId)})`);

export async function setShowOtherComputers(show: boolean): Promise<void> {
  await setMeta('showOtherComputers', show ? '1' : '0');
  notifyDataChanged();
}

export type DeviceCount = { id: number; model: string; serial: number | null; bleName: string; name: string | null; label: string; dives: number; isMain: boolean };

export async function listDeviceCounts(): Promise<DeviceCount[]> {
  const conn = await getDb();
  const v = await getVisibility();
  const rows = await conn.getAllAsync<{ id: number; model: string; serial: number | null; ble_name: string; name: string | null; n: number }>(
    `SELECT dv.id, dv.model, dv.serial, dv.ble_name, dv.name, COUNT(d.id) AS n FROM devices dv
     LEFT JOIN dives d ON d.device_id = dv.id AND d.duplicate_of IS NULL AND d.deleted_at IS NULL GROUP BY dv.id ORDER BY n DESC`,
  );
  return rows.map((r) => ({
    id: r.id,
    model: r.model,
    serial: r.serial,
    bleName: r.ble_name,
    name: r.name,
    label: deviceLabel(r),
    dives: r.n,
    isMain: r.id === v.mainId,
  }));
}

/** Phone and computer times differ by more than 2 minutes and the user has not chosen yet. */
const TIME_CONFLICT_SQL = `(d.phone_datetime IS NOT NULL AND d.time_choice IS NULL
  AND ABS(strftime('%s', d.phone_datetime) - strftime('%s', COALESCE(d.watch_datetime, d.datetime))) > 120)`;

const SUMMARY_SELECT = `
  SELECT d.id, d.datetime, d.duration_sec, d.max_depth, d.avg_depth, d.temp_min, d.o2,
         d.ascent_warnings, d.fast_ascents, d.max_ascent_rate, d.site_id, d.rating, d.favorite, d.needs_fix,
         s.name AS site_name, ${TIME_CONFLICT_SQL} AS time_conflict,
         (d.lat IS NOT NULL OR s.lat IS NOT NULL) AS has_gps,
         (SELECT COUNT(*) FROM dives d2
           WHERE (COALESCE(d2.datetime, '') < COALESCE(d.datetime, '')
              OR (COALESCE(d2.datetime, '') = COALESCE(d.datetime, '') AND d2.id <= d.id)) AND {{VISIBLE_D2}}) AS number,
         d.device_id, dv.model AS device_model, dv.serial AS device_serial, dv.name AS device_name,
         d.thumb, s.country AS site_country, s.region AS site_region, d.lat, d.lon, s.lat AS site_lat, s.lon AS site_lon
  FROM dives d LEFT JOIN sites s ON s.id = d.site_id LEFT JOIN devices dv ON dv.id = d.device_id`;

const summarySelect = (v: Visibility) => SUMMARY_SELECT.replace('{{VISIBLE_D2}}', visibleSql(v, 'd2'));

type SummaryRow = {
  id: number;
  number: number;
  datetime: string | null;
  duration_sec: number | null;
  max_depth: number | null;
  avg_depth: number | null;
  temp_min: number | null;
  o2: number | null;
  ascent_warnings: number;
  fast_ascents: number;
  max_ascent_rate: number | null;
  site_id: number | null;
  site_name: string | null;
  time_conflict: number;
  has_gps: number;
  device_id: number | null;
  device_model: string | null;
  device_serial: number | null;
  device_name: string | null;
  rating: number | null;
  favorite: number | null;
  needs_fix: number | null;
  thumb: string | null;
  site_country: string | null;
  site_region: string | null;
  lat: number | null;
  lon: number | null;
  site_lat: number | null;
  site_lon: number | null;
};

const toSummary = (r: SummaryRow, v?: Visibility): DiveSummary => ({
  id: r.id,
  number: r.number,
  datetime: r.datetime,
  durationSec: r.duration_sec,
  maxDepth: r.max_depth,
  avgDepth: r.avg_depth,
  tempMin: r.temp_min,
  o2: r.o2,
  ascentWarnings: r.ascent_warnings,
  fastAscents: r.fast_ascents,
  maxAscentRate: r.max_ascent_rate,
  siteId: r.site_id,
  siteName: r.site_name,
  rating: r.rating,
  favorite: !!r.favorite,
  needsFix: !!r.needs_fix,
  timeConflict: !!r.time_conflict,
  hasGps: !!r.has_gps,
  deviceId: r.device_id,
  otherComputer:
    v && v.mainId !== null && r.device_id !== null && r.device_id !== v.mainId
      ? deviceLabel({ name: r.device_name, model: r.device_model, serial: r.device_serial })
      : null,
  thumb: r.thumb,
  siteCountry: r.site_country,
  siteRegion: r.site_region,
  lat: r.lat,
  lon: r.lon,
  siteLat: r.site_lat,
  siteLon: r.site_lon,
});

export async function listDives(filter: { siteId?: number; ids?: number[] } = {}): Promise<DiveSummary[]> {
  const conn = await getDb();
  const v = await getVisibility();
  const sel = summarySelect(v);
  if (filter.ids) {
    if (!filter.ids.length) return [];
    const rows = await conn.getAllAsync<SummaryRow>(
      `${sel} WHERE d.id IN (${filter.ids.map(() => '?').join(',')}) ORDER BY d.datetime DESC, d.id DESC`,
      ...filter.ids,
    );
    return rows.map((r) => toSummary(r, v));
  }
  const rows =
    filter.siteId !== undefined
      ? await conn.getAllAsync<SummaryRow>(`${sel} WHERE ${visibleSql(v)} AND d.site_id = ? ORDER BY d.datetime DESC, d.id DESC`, filter.siteId)
      : await conn.getAllAsync<SummaryRow>(`${sel} WHERE ${visibleSql(v)} ORDER BY d.datetime DESC, d.id DESC`);
  if (rows.some((r) => r.thumb === null)) void backfillThumbs();
  return rows.map((r) => toSummary(r, v));
}

export async function getDive(id: number): Promise<DiveDetail | null> {
  const conn = await getDb();
  const v = await getVisibility();
  const summary = await conn.getFirstAsync<SummaryRow>(`${summarySelect(v)} WHERE d.id = ?`, id);
  if (!summary) return null;
  const row = await conn.getFirstAsync<{
    lat: number | null;
    lon: number | null;
    gps_source: string | null;
    site_lat: number | null;
    site_lon: number | null;
    device_id: number | null;
    device_model: string | null;
    fingerprint: string;
    buddy: string | null;
    notes: string | null;
    raw: string;
    watch_datetime: string | null;
    phone_datetime: string | null;
    phone_time_source: string | null;
    time_choice: 'watch' | 'phone' | null;
    deleted_at: string | null;
  }>(
    `SELECT d.lat, d.lon, d.gps_source, s.lat AS site_lat, s.lon AS site_lon,
            d.device_id, COALESCE(dv.name, dv.model) AS device_model, d.fingerprint, d.buddy, d.notes, d.raw,
            d.watch_datetime, d.phone_datetime, d.phone_time_source, d.time_choice, d.deleted_at
     FROM dives d LEFT JOIN devices dv ON dv.id = d.device_id LEFT JOIN sites s ON s.id = d.site_id WHERE d.id = ?`,
    id,
  );
  if (!row) return null;
  return {
    ...toSummary(summary, v),
    lat: row.lat,
    lon: row.lon,
    gpsSource: row.gps_source,
    siteLat: row.site_lat,
    siteLon: row.site_lon,
    deviceId: row.device_id,
    deviceModel: row.device_model,
    fingerprint: row.fingerprint,
    buddy: row.buddy,
    notes: row.notes,
    raw: parseRawDive(row.raw),
    watchDatetime: row.watch_datetime ?? summary.datetime,
    phoneDatetime: row.phone_datetime,
    phoneTimeSource: row.phone_time_source,
    timeChoice: row.time_choice,
    deletedAt: row.deleted_at,
  };
}

/** The dive right before this one (for the surface interval). */
export async function getPreviousDive(datetime: string | null): Promise<{ datetime: string | null; durationSec: number | null } | null> {
  if (!datetime) return null;
  const conn = await getDb();
  const row = await conn.getFirstAsync<{ datetime: string | null; duration_sec: number | null }>(
    'SELECT datetime, duration_sec FROM dives WHERE datetime < ? AND deleted_at IS NULL ORDER BY datetime DESC LIMIT 1',
    datetime,
  );
  return row ? { datetime: row.datetime, durationSec: row.duration_sec } : null;
}

export async function updateDive(
  id: number,
  fields: Partial<{ siteId: number | null; buddy: string | null; notes: string | null; rating: number | null; favorite: number; needsFix: number }>,
): Promise<void> {
  const conn = await getDb();
  const map: Record<string, string> = { siteId: 'site_id', buddy: 'buddy', notes: 'notes', rating: 'rating', favorite: 'favorite', needsFix: 'needs_fix' };
  const keys = Object.keys(fields) as (keyof typeof fields)[];
  if (!keys.length) return;
  await conn.runAsync(
    `UPDATE dives SET ${keys.map((k) => `${map[k]} = ?`).join(', ')} WHERE id = ?`,
    ...keys.map((k) => fields[k] ?? null),
    id,
  );
  notifyDataChanged();
}

/**
 * The user's choice of a site for a dive. With gps, the dive's own position
 * is replaced by the site's (the old one was somewhere else).
 */
export async function setDiveSite(id: number, siteId: number | null, gps?: { lat: number; lon: number } | null): Promise<void> {
  const conn = await getDb();
  if (gps) await conn.runAsync("UPDATE dives SET site_id = ?, lat = ?, lon = ?, gps_source = 'site' WHERE id = ?", siteId, gps.lat, gps.lon, id);
  else await conn.runAsync('UPDATE dives SET site_id = ? WHERE id = ?', siteId, id);
  notifyDataChanged();
}

/** Same site for all dives of that calendar day without a site yet. */
export async function setSiteForDay(datetime: string, siteId: number): Promise<number> {
  const conn = await getDb();
  const day = datetime.slice(0, 10);
  const result = await conn.runAsync(
    "UPDATE dives SET site_id = ? WHERE site_id IS NULL AND deleted_at IS NULL AND substr(datetime, 1, 10) = ?",
    siteId,
    day,
  );
  notifyDataChanged();
  return result.changes;
}

/** Other dives of the same day that have no site yet. */
export async function countUnassignedOnDay(datetime: string, exceptId: number): Promise<number> {
  const conn = await getDb();
  const row = await conn.getFirstAsync<{ n: number }>(
    'SELECT COUNT(*) AS n FROM dives WHERE site_id IS NULL AND deleted_at IS NULL AND id != ? AND substr(datetime, 1, 10) = ?',
    exceptId,
    datetime.slice(0, 10),
  );
  return row?.n ?? 0;
}

/**
 * Sites of other dives within a few days of this one (the same trip), most
 * dives first, then the closest in time. Hints when choosing a site.
 */
export async function tripSiteIds(datetime: string, exceptId: number, days = 4): Promise<number[]> {
  const conn = await getDb();
  const rows = await conn.getAllAsync<{ site_id: number }>(
    `SELECT site_id FROM dives
     WHERE site_id IS NOT NULL AND deleted_at IS NULL AND id != ? AND datetime IS NOT NULL
       AND abs(julianday(datetime) - julianday(?)) <= ?
     GROUP BY site_id
     ORDER BY COUNT(*) DESC, min(abs(julianday(datetime) - julianday(?))) ASC
     LIMIT 10`,
    exceptId,
    datetime,
    days,
    datetime,
  );
  return rows.map((r) => r.site_id);
}

/* ------------------------------------------------------------------------ */
/* Trash: deleted dives stay for a year and can be restored                 */
/* ------------------------------------------------------------------------ */

/** How long a dive stays in the trash before it is deleted for good. */
export const TRASH_KEEP_DAYS = 365;

/** Moves a dive (with its hidden duplicates) to the trash. Nothing is deleted yet. */
export async function trashDive(id: number): Promise<void> {
  await backupNow('before-delete');
  const conn = await getDb();
  await conn.runAsync(
    "UPDATE dives SET deleted_at = datetime('now') WHERE (id = ? OR duplicate_of = ?) AND deleted_at IS NULL",
    id,
    id,
  );
  notifyDataChanged();
}

/** Takes a dive (and the duplicates trashed with it) out of the trash. */
export async function restoreDive(id: number): Promise<void> {
  await backupNow('before-restore-trash');
  const conn = await getDb();
  const row = await conn.getFirstAsync<{ deleted_at: string | null }>('SELECT deleted_at FROM dives WHERE id = ?', id);
  if (!row?.deleted_at) return;
  await conn.runAsync('UPDATE dives SET deleted_at = NULL WHERE (id = ? OR duplicate_of = ?) AND deleted_at = ?', id, id, row.deleted_at);
  notifyDataChanged();
}

/** Deletes a dive from the trash for good (a full new download from the computer may bring it back). */
export async function deleteDiveForever(id: number): Promise<void> {
  await backupNow('before-delete-forever');
  const conn = await getDb();
  await conn.runAsync('DELETE FROM dives WHERE (id = ? OR duplicate_of = ?) AND deleted_at IS NOT NULL', id, id);
  notifyDataChanged();
}

/** Deletes dives that have been in the trash longer than a year. Returns how many. Never throws. */
export async function purgeTrash(): Promise<number> {
  try {
    const conn = await getDb();
    const cutoff = `-${TRASH_KEEP_DAYS} days`;
    const n = await conn.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM dives WHERE deleted_at IS NOT NULL AND deleted_at <= datetime('now', ?)", cutoff);
    if (!n?.n) return 0;
    await backupNow('before-trash-purge');
    const r = await conn.runAsync("DELETE FROM dives WHERE deleted_at IS NOT NULL AND deleted_at <= datetime('now', ?)", cutoff);
    diag('DB', `Trash: ${r.changes} dives older than ${TRASH_KEEP_DAYS} days deleted`);
    notifyDataChanged();
    return r.changes;
  } catch (e) {
    diag('DB', `Trash purge failed: ${(e as Error).message}`);
    return 0;
  }
}

export type TrashDive = {
  id: number;
  datetime: string | null;
  durationSec: number | null;
  maxDepth: number | null;
  siteName: string | null;
  device: string | null;
  /** UTC, 'YYYY-MM-DD HH:MM:SS'. */
  deletedAt: string;
  /** UTC date when it will be deleted for good. */
  purgeAt: string;
};

/** Dives in the trash, most recently deleted first (hidden duplicates go with their dive). */
export async function listTrash(): Promise<TrashDive[]> {
  const conn = await getDb();
  const rows = await conn.getAllAsync<{
    id: number;
    datetime: string | null;
    duration_sec: number | null;
    max_depth: number | null;
    site_name: string | null;
    model: string | null;
    serial: number | null;
    name: string | null;
    deleted_at: string;
    purge_at: string;
  }>(
    `SELECT d.id, d.datetime, d.duration_sec, d.max_depth, s.name AS site_name, dv.model, dv.serial, dv.name, d.deleted_at,
            datetime(d.deleted_at, '+${TRASH_KEEP_DAYS} days') AS purge_at
     FROM dives d LEFT JOIN sites s ON s.id = d.site_id LEFT JOIN devices dv ON dv.id = d.device_id
     WHERE d.deleted_at IS NOT NULL AND (d.duplicate_of IS NULL OR d.duplicate_of NOT IN (SELECT id FROM dives WHERE deleted_at IS NOT NULL))
     ORDER BY d.deleted_at DESC, d.datetime DESC`,
  );
  return rows.map((r) => ({
    id: r.id,
    datetime: r.datetime,
    durationSec: r.duration_sec,
    maxDepth: r.max_depth,
    siteName: r.site_name,
    device: r.model ? deviceLabel(r) : null,
    deletedAt: r.deleted_at,
    purgeAt: r.purge_at,
  }));
}

export async function countTrash(): Promise<number> {
  const conn = await getDb();
  const row = await conn.getFirstAsync<{ n: number }>(
    'SELECT COUNT(*) AS n FROM dives WHERE deleted_at IS NOT NULL AND (duplicate_of IS NULL OR duplicate_of NOT IN (SELECT id FROM dives WHERE deleted_at IS NOT NULL))',
  );
  return row?.n ?? 0;
}

/** A trashed dive with its light profile, to check it against the logbook before restoring. */
export async function getTrashProfile(id: number): Promise<ProfileDive | null> {
  const rows = await queryProfiles('d.id = ? AND d.deleted_at IS NOT NULL', id);
  return rows[0] ?? null;
}

export async function getStats(): Promise<LogbookStats> {
  const conn = await getDb();
  const row = await conn.getFirstAsync<{ dives: number; total: number | null; max_depth: number | null; min_temp: number | null; last: string | null }>(
    `SELECT COUNT(*) AS dives, SUM(duration_sec) AS total, MAX(max_depth) AS max_depth, MIN(temp_min) AS min_temp, MAX(datetime) AS last FROM dives d WHERE ${visibleSql(await getVisibility())}`,
  );
  return {
    dives: row?.dives ?? 0,
    totalSec: row?.total ?? 0,
    maxDepth: row?.max_depth ?? null,
    minTemp: row?.min_temp ?? null,
    lastDive: row?.last ?? null,
  };
}

export async function exportAll(): Promise<object> {
  const conn = await getDb();
  const dives = await conn.getAllAsync<Record<string, unknown> & { raw: string }>('SELECT * FROM dives WHERE deleted_at IS NULL ORDER BY datetime');
  const sites = await conn.getAllAsync('SELECT * FROM sites ORDER BY name');
  const devices = await conn.getAllAsync('SELECT * FROM devices');
  return {
    format: 'safetystop-logbook',
    version: 1,
    exportedAt: new Date().toISOString(),
    devices,
    sites,
    dives: dives.map((d) => ({ ...d, raw: JSON.parse(d.raw) })),
  };
}

/* ------------------------------------------------------------------------ */
/* Sites                                                                    */
/* ------------------------------------------------------------------------ */

type SiteRow = {
  id: number;
  name: string;
  region: string | null;
  country: string | null;
  catalog_id: string | null;
  lat: number | null;
  lon: number | null;
  notes: string | null;
  dive_count: number;
  last_dive: string | null;
  share: number | null;
  community_id: string | null;
};

const toSite = (r: SiteRow): Site => ({
  id: r.id,
  name: r.name,
  region: r.region,
  country: r.country,
  catalogId: r.catalog_id,
  lat: r.lat,
  lon: r.lon,
  notes: r.notes,
  diveCount: r.dive_count,
  lastDive: r.last_dive,
  share: r.share,
  communityId: r.community_id,
});

const SITE_SELECT = `
  SELECT s.*, COUNT(d.id) AS dive_count, MAX(d.datetime) AS last_dive
  FROM sites s LEFT JOIN dives d ON d.site_id = s.id AND d.deleted_at IS NULL`;

export async function listSites(): Promise<Site[]> {
  const conn = await getDb();
  const rows = await conn.getAllAsync<SiteRow>(`${SITE_SELECT} GROUP BY s.id ORDER BY last_dive DESC NULLS LAST, s.name COLLATE NOCASE`);
  return rows.map(toSite);
}

export async function getSite(id: number): Promise<Site | null> {
  const conn = await getDb();
  const row = await conn.getFirstAsync<SiteRow>(`${SITE_SELECT} WHERE s.id = ? GROUP BY s.id`, id);
  return row ? toSite(row) : null;
}

export async function saveSite(site: {
  id?: number;
  name: string;
  region: string | null;
  lat: number | null;
  lon: number | null;
  notes: string | null;
  country?: string | null;
  catalogId?: string | null;
  /** Share with everyone (community sites); undefined keeps the current choice. */
  share?: boolean;
}): Promise<number> {
  const conn = await getDb();
  const share = site.share === undefined ? null : site.share ? 1 : 0;
  if (site.id) {
    await conn.runAsync(
      'UPDATE sites SET name = ?, region = ?, lat = ?, lon = ?, notes = ?, country = COALESCE(?, country), catalog_id = COALESCE(?, catalog_id), share = COALESCE(?, share) WHERE id = ?',
      site.name,
      site.region,
      site.lat,
      site.lon,
      site.notes,
      site.country ?? null,
      site.catalogId ?? null,
      share,
      site.id,
    );
    notifyDataChanged();
    return site.id;
  }
  const result = await conn.runAsync(
    'INSERT INTO sites (name, region, lat, lon, notes, country, catalog_id, share) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    site.name,
    site.region,
    site.lat,
    site.lon,
    site.notes,
    site.country ?? null,
    site.catalogId ?? null,
    share,
  );
  notifyDataChanged();
  return result.lastInsertRowId;
}

/** My site for a catalog entry: the existing one, or a new copy. */
export async function adoptCatalogSite(entry: { id: string; name: string; lat: number; lon: number; cc: string; country: string | null }): Promise<number> {
  const conn = await getDb();
  const existing = await conn.getFirstAsync<{ id: number }>('SELECT id FROM sites WHERE catalog_id = ?', entry.id);
  if (existing) return existing.id;
  return saveSite({
    name: entry.name,
    region: entry.country,
    lat: entry.lat,
    lon: entry.lon,
    notes: null,
    country: entry.cc || null,
    catalogId: entry.id,
  });
}

export async function deleteSite(id: number): Promise<void> {
  const conn = await getDb();
  // A site shared with everyone stops being shared at the next sync.
  await conn.runAsync('INSERT OR IGNORE INTO community_unpublish (community_key) SELECT community_key FROM sites WHERE id = ? AND community_key IS NOT NULL', id);
  await conn.runAsync('DELETE FROM sites WHERE id = ?', id);
  notifyDataChanged();
}

/* ------------------------------------------------------------------------ */
/* No-fly, statistics, photos                                               */
/* ------------------------------------------------------------------------ */

/** Dives of the last few days, for the no-fly reminder. */
export async function recentDives(): Promise<{ datetime: string | null; durationSec: number | null; hadDeco: boolean }[]> {
  const conn = await getDb();
  const since = new Date(Date.now() - 4 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  const rows = await conn.getAllAsync<{ datetime: string | null; duration_sec: number | null; had_deco: number | null }>(
    // Only the user's own dives count for flying (not a buddy's computer).
    `SELECT datetime, duration_sec, had_deco FROM dives d WHERE datetime >= ? AND ${visibleSql({ ...(await getVisibility()), showOthers: false })} ORDER BY datetime DESC`,
    since,
  );
  return rows.map((r) => ({ datetime: r.datetime, durationSec: r.duration_sec, hadDeco: r.had_deco === 1 }));
}

export type StatsDive = {
  id: number;
  datetime: string | null;
  durationSec: number | null;
  maxDepth: number | null;
  tempMin: number | null;
  ascentWarnings: number;
  fastAscents: number;
  maxAscentRate: number | null;
  o2: number | null;
  siteId: number | null;
  siteName: string | null;
  siteCountry: string | null;
  siteRegion: string | null;
  lat: number | null;
  lon: number | null;
  siteLat: number | null;
  siteLon: number | null;
};

export async function statsDives(): Promise<StatsDive[]> {
  const conn = await getDb();
  const rows = await conn.getAllAsync<{
    id: number;
    datetime: string | null;
    duration_sec: number | null;
    max_depth: number | null;
    temp_min: number | null;
    ascent_warnings: number;
    fast_ascents: number;
    max_ascent_rate: number | null;
    o2: number | null;
    site_id: number | null;
    site_name: string | null;
    country: string | null;
    region: string | null;
    lat: number | null;
    lon: number | null;
    site_lat: number | null;
    site_lon: number | null;
  }>(
    `SELECT d.id, d.datetime, d.duration_sec, d.max_depth, d.temp_min, d.ascent_warnings, d.fast_ascents,
            d.max_ascent_rate, d.o2, d.site_id, s.name AS site_name, s.country, s.region,
            d.lat, d.lon, s.lat AS site_lat, s.lon AS site_lon
     FROM dives d LEFT JOIN sites s ON s.id = d.site_id WHERE ${visibleSql(await getVisibility())} ORDER BY d.datetime`,
  );
  return rows.map((r) => ({
    id: r.id,
    datetime: r.datetime,
    durationSec: r.duration_sec,
    maxDepth: r.max_depth,
    tempMin: r.temp_min,
    ascentWarnings: r.ascent_warnings,
    fastAscents: r.fast_ascents,
    maxAscentRate: r.max_ascent_rate,
    o2: r.o2,
    siteId: r.site_id,
    siteName: r.site_name,
    siteCountry: r.country,
    siteRegion: r.region,
    lat: r.lat,
    lon: r.lon,
    siteLat: r.site_lat,
    siteLon: r.site_lon,
  }));
}

export type Photo = { id: number; diveId: number; uri: string; lat: number | null; lon: number | null; takenAt: string | null };

export async function listPhotos(diveId: number): Promise<Photo[]> {
  const conn = await getDb();
  const rows = await conn.getAllAsync<{ id: number; dive_id: number; uri: string; lat: number | null; lon: number | null; taken_at: string | null }>(
    'SELECT * FROM dive_photos WHERE dive_id = ? ORDER BY COALESCE(taken_at, created_at), id',
    diveId,
  );
  return rows.map((r) => ({ id: r.id, diveId: r.dive_id, uri: r.uri, lat: r.lat, lon: r.lon, takenAt: r.taken_at }));
}

export async function addPhoto(p: { diveId: number; uri: string; lat: number | null; lon: number | null; takenAt: string | null }): Promise<void> {
  const conn = await getDb();
  await conn.runAsync('INSERT INTO dive_photos (dive_id, uri, lat, lon, taken_at) VALUES (?, ?, ?, ?, ?)', p.diveId, p.uri, p.lat, p.lon, p.takenAt);
  notifyDataChanged();
}

export async function deletePhoto(id: number): Promise<string | null> {
  const conn = await getDb();
  const row = await conn.getFirstAsync<{ uri: string }>('SELECT uri FROM dive_photos WHERE id = ?', id);
  await conn.runAsync('DELETE FROM dive_photos WHERE id = ?', id);
  notifyDataChanged();
  return row?.uri ?? null;
}

/** For tests and debugging. */
export function isOpen(): boolean {
  return db !== null;
}

/* ------------------------------------------------------------------------ */
/* Positions and GPS import                                                 */
/* ------------------------------------------------------------------------ */

/** Local wall-clock time like dive times: "2026-12-08T10:15:00". */
export function localNow(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export type SavedPosition = { id: number; at: string; lat: number; lon: number; accuracy: number | null };

export async function addPosition(p: { at: string; lat: number; lon: number; accuracy: number | null }): Promise<void> {
  const conn = await getDb();
  await conn.runAsync('INSERT INTO positions (at, lat, lon, accuracy) VALUES (?, ?, ?, ?)', p.at, p.lat, p.lon, p.accuracy);
  notifyDataChanged();
}

export async function listPositions(): Promise<SavedPosition[]> {
  const conn = await getDb();
  return conn.getAllAsync<SavedPosition>('SELECT id, at, lat, lon, accuracy FROM positions ORDER BY at DESC');
}

export async function deletePosition(id: number): Promise<void> {
  const conn = await getDb();
  await conn.runAsync('DELETE FROM positions WHERE id = ?', id);
  notifyDataChanged();
}

export type DiveTime = { id: number; datetime: string | null; durationSec: number | null; lat: number | null; lon: number | null; siteId: number | null };

export async function listDiveTimes(): Promise<DiveTime[]> {
  const conn = await getDb();
  const rows = await conn.getAllAsync<{ id: number; datetime: string | null; duration_sec: number | null; lat: number | null; lon: number | null; site_id: number | null }>(
    'SELECT id, datetime, duration_sec, lat, lon, site_id FROM dives WHERE deleted_at IS NULL ORDER BY datetime',
  );
  return rows.map((r) => ({ id: r.id, datetime: r.datetime, durationSec: r.duration_sec, lat: r.lat, lon: r.lon, siteId: r.site_id }));
}

/** Assigns a site by name (an existing one with that name, else a new one) to dives without a site. */
export async function assignSiteByName(
  diveIds: number[],
  site: { name: string; lat: number | null; lon: number | null; region?: string | null; country?: string | null; catalogId?: string | null },
): Promise<void> {
  if (!diveIds.length) return;
  const conn = await getDb();
  const existing = await conn.getFirstAsync<{ id: number; lat: number | null }>('SELECT id, lat FROM sites WHERE name = ? COLLATE NOCASE', site.name);
  let id = existing?.id;
  if (!id) {
    id = await saveSite({ name: site.name, region: site.region ?? null, lat: site.lat, lon: site.lon, notes: null, country: site.country ?? null, catalogId: site.catalogId ?? null });
  } else if (existing && existing.lat === null && site.lat !== null) {
    await conn.runAsync('UPDATE sites SET lat = ?, lon = ?, catalog_id = COALESCE(catalog_id, ?) WHERE id = ?', site.lat, site.lon, site.catalogId ?? null, id);
  }
  // Only fills a missing country, never changes one.
  if (existing && site.country) await conn.runAsync('UPDATE sites SET country = ? WHERE id = ? AND country IS NULL', site.country, id);
  const marks = diveIds.map(() => '?').join(',');
  await conn.runAsync(`UPDATE dives SET site_id = ? WHERE site_id IS NULL AND id IN (${marks})`, id, ...diveIds);
  notifyDataChanged();
}

/* ------------------------------------------------------------------------ */
/* Two times: dive computer clock vs phone                                  */
/* ------------------------------------------------------------------------ */

const shiftWall = (wall: string, minutes: number) => new Date(Date.parse(wall.slice(0, 19) + 'Z') + minutes * 60000).toISOString().slice(0, 19);
const wallDiffMin = (a: string, b: string) => Math.round((Date.parse(a.slice(0, 19) + 'Z') - Date.parse(b.slice(0, 19) + 'Z')) / 60000);

/**
 * Stores the phone's time for a dive. The phone's time is preferred: when it
 * differs from the computer's, it becomes the displayed time until the user
 * picks one (unless they already did).
 */
export async function setPhoneTime(id: number, phoneDatetime: string, source: string): Promise<void> {
  const conn = await getDb();
  await conn.runAsync(
    `UPDATE dives SET phone_datetime = ?, phone_time_source = ?,
       datetime = CASE WHEN time_choice IS NULL OR time_choice = 'phone' THEN ? ELSE datetime END
     WHERE id = ?`,
    phoneDatetime,
    source,
    phoneDatetime,
    id,
  );
  notifyDataChanged();
}

/** The user's decision which time is right; clears the warning. */
export async function chooseDiveTime(id: number, choice: 'watch' | 'phone'): Promise<void> {
  const conn = await getDb();
  await conn.runAsync(
    `UPDATE dives SET time_choice = ?,
       datetime = CASE WHEN ? = 'phone' THEN COALESCE(phone_datetime, datetime) ELSE COALESCE(watch_datetime, datetime) END
     WHERE id = ?`,
    choice,
    choice,
    id,
  );
  notifyDataChanged();
}

export type ClockDive = {
  id: number;
  deviceId: number | null;
  watch: string;
  phone: string | null;
  choice: string | null;
  durationSec: number | null;
  maxDepth: number | null;
  lat: number | null;
  siteId: number | null;
  /** In the trash: imports recognise it (so it does not come back as new) but leave it alone. */
  trashed: boolean;
};

export async function listClockDives(): Promise<ClockDive[]> {
  const conn = await getDb();
  const rows = await conn.getAllAsync<{
    id: number;
    device_id: number | null;
    watch: string | null;
    phone_datetime: string | null;
    time_choice: string | null;
    duration_sec: number | null;
    max_depth: number | null;
    lat: number | null;
    site_id: number | null;
    deleted_at: string | null;
  }>(
    `SELECT id, device_id, COALESCE(watch_datetime, datetime) AS watch, phone_datetime, time_choice, duration_sec, max_depth, lat, site_id, deleted_at
     FROM dives WHERE COALESCE(watch_datetime, datetime) IS NOT NULL ORDER BY watch`,
  );
  return rows.map((r) => ({
    id: r.id,
    deviceId: r.device_id,
    watch: r.watch!,
    phone: r.phone_datetime,
    choice: r.time_choice,
    durationSec: r.duration_sec,
    maxDepth: r.max_depth,
    lat: r.lat,
    siteId: r.site_id,
    trashed: r.deleted_at !== null,
  }));
}

/**
 * Applies a clock difference (phone − computer, minutes) to dives and confirms
 * the phone time for them. Dives where the user already chose stay untouched.
 */
export async function applyClockOffset(ids: number[], offsetMin: number, source: string, force = false): Promise<number> {
  const conn = await getDb();
  let n = 0;
  for (const d of (await listClockDives()).filter((x) => ids.includes(x.id) && !x.trashed && (force || !x.choice))) {
    const phone = shiftWall(d.watch, offsetMin);
    await conn.runAsync(
      `UPDATE dives SET phone_datetime = ?, phone_time_source = ?, time_choice = 'phone', datetime = ? WHERE id = ?`,
      d.phone && Math.abs(wallDiffMin(d.phone, phone)) <= 2 ? d.phone : phone,
      d.phone && Math.abs(wallDiffMin(d.phone, phone)) <= 2 ? 'diverlog' : source,
      d.phone && Math.abs(wallDiffMin(d.phone, phone)) <= 2 ? d.phone : phone,
      d.id,
    );
    n++;
  }
  notifyDataChanged();
  return n;
}

export async function countTimeConflicts(): Promise<{ count: number; firstId: number | null }> {
  const conn = await getDb();
  const row = await conn.getFirstAsync<{ n: number; first: number | null }>(
    `SELECT COUNT(*) AS n, MIN(d.id) AS first FROM dives d WHERE d.deleted_at IS NULL AND ${TIME_CONFLICT_SQL}`,
  );
  return { count: row?.n ?? 0, firstId: row?.first ?? null };
}

/** Notes: only fills them in when empty (never overwrites what the user wrote). */
export async function fillNotesIfEmpty(id: number, notes: string): Promise<void> {
  const conn = await getDb();
  await conn.runAsync(`UPDATE dives SET notes = ? WHERE id = ? AND (notes IS NULL OR TRIM(notes) = '')`, notes, id);
}

/* ------------------------------------------------------------------------ */
/* Backups                                                                  */
/* ------------------------------------------------------------------------ */

/** Snapshot of the whole logbook now (see backup.ts). Never throws. */
/**
 * Runs many writes as one SQLite transaction: one commit (one disk sync)
 * instead of one per statement, which is what makes a bulk import slow.
 * Not nestable; on an error nothing of the chunk is kept.
 */
export async function inTransaction<T>(fn: () => Promise<T>): Promise<T> {
  const conn = await getDb();
  let out!: T;
  await conn.withTransactionAsync(async () => {
    out = await fn();
  });
  return out;
}

export async function backupNow(reason: string): Promise<boolean> {
  try {
    await snapshotDatabase(await getDb(), reason);
    return true;
  } catch (e) {
    diag('BACKUP', `Backup (${reason}) failed: ${(e as Error).message}`);
    return false;
  }
}

/** One automatic snapshot per day the app is opened. */
export async function dailyBackup(): Promise<void> {
  const today = localNow().slice(0, 10);
  const last = listBackups()[0];
  if (last?.date.startsWith(today)) return;
  const conn = await getDb();
  const n = await conn.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM dives');
  if (!n?.n) return;
  await backupNow('daily');
}

/** Replaces the logbook with a snapshot; the caller reloads the app. */
export async function restoreFromBackup(file: FsFile): Promise<void> {
  const conn = await getDb();
  await restoreDatabase(conn, file);
  db = null;
  ready = null;
}

/* ------------------------------------------------------------------------ */
/* Duplicates                                                               */
/* ------------------------------------------------------------------------ */

export type ProfileDive = {
  id: number;
  deviceId: number | null;
  device: string | null;
  datetime: string | null;
  durationSec: number | null;
  maxDepth: number | null;
  avgDepth: number | null;
  tempMin: number | null;
  siteName: string | null;
  lat: number | null;
  notes: string | null;
  /** [seconds, metres], at most ~120 points. */
  profile: [number, number][];
};

/** Profiles never change after download: parse each dive's samples once per app run. */
const profileCache = new Map<number, [number, number][]>();

function lightProfile(raw: string): [number, number][] {
  try {
    const samples = parseRawDive(raw).samples.filter((x) => x.depth !== undefined);
    const step = Math.max(1, Math.ceil(samples.length / 120));
    return samples.filter((_, i) => i % step === 0).map((x) => [x.t, x.depth!]);
  } catch {
    return [];
  }
}

/** All dives in the logbook (not hidden, not in the trash) with a light profile for comparisons. */
export function listProfiles(): Promise<ProfileDive[]> {
  return queryProfiles('d.duplicate_of IS NULL AND d.deleted_at IS NULL');
}

async function queryProfiles(where: string, ...params: number[]): Promise<ProfileDive[]> {
  const conn = await getDb();
  const rows = await conn.getAllAsync<{
    id: number;
    device_id: number | null;
    model: string | null;
    serial: number | null;
    device_name: string | null;
    datetime: string | null;
    duration_sec: number | null;
    max_depth: number | null;
    avg_depth: number | null;
    temp_min: number | null;
    site_name: string | null;
    lat: number | null;
    notes: string | null;
  }>(
    `SELECT d.id, d.device_id, dv.model, dv.serial, dv.name AS device_name, d.datetime, d.duration_sec, d.max_depth, d.avg_depth, d.temp_min,
            s.name AS site_name, d.lat, d.notes
     FROM dives d LEFT JOIN devices dv ON dv.id = d.device_id LEFT JOIN sites s ON s.id = d.site_id
     WHERE ${where} ORDER BY d.datetime`,
    ...params,
  );
  const missing = rows.filter((r) => !profileCache.has(r.id)).map((r) => r.id);
  for (let i = 0; i < missing.length; i += 50) {
    const ids = missing.slice(i, i + 50);
    const raws = await conn.getAllAsync<{ id: number; raw: string }>(`SELECT id, raw FROM dives WHERE id IN (${ids.map(() => '?').join(',')})`, ...ids);
    for (const r of raws) profileCache.set(r.id, lightProfile(r.raw));
  }
  return rows.map((r) => ({
    id: r.id,
    deviceId: r.device_id,
    device: r.model ? deviceLabel({ name: r.device_name, model: r.model, serial: r.serial }) : null,
    datetime: r.datetime,
    durationSec: r.duration_sec,
    maxDepth: r.max_depth,
    avgDepth: r.avg_depth,
    tempMin: r.temp_min,
    siteName: r.site_name,
    lat: r.lat,
    notes: r.notes,
    profile: profileCache.get(r.id) ?? [],
  }));
}

export async function listDismissedPairs(): Promise<Set<string>> {
  const conn = await getDb();
  const rows = await conn.getAllAsync<{ a: number; b: number }>('SELECT a, b FROM dup_dismissed');
  return new Set(rows.map((r) => `${Math.min(r.a, r.b)}-${Math.max(r.a, r.b)}`));
}

export async function dismissDuplicate(a: number, b: number): Promise<void> {
  const conn = await getDb();
  await conn.runAsync('INSERT OR IGNORE INTO dup_dismissed (a, b) VALUES (?, ?)', Math.min(a, b), Math.max(a, b));
  notifyDataChanged();
}

/**
 * Keeps `keepId` and hides `hideId` as its duplicate. What the hidden dive has
 * and the kept one lacks (GPS, site, notes, phone time, rating, heart, „do poprawy”) moves over.
 */
export async function mergeDuplicate(keepId: number, hideId: number): Promise<void> {
  await backupNow('before-merge');
  const conn = await getDb();
  await conn.runAsync(
    `UPDATE dives SET
       lat = COALESCE(lat, (SELECT lat FROM dives WHERE id = ?)),
       lon = COALESCE(lon, (SELECT lon FROM dives WHERE id = ?)),
       gps_source = COALESCE(gps_source, (SELECT gps_source FROM dives WHERE id = ?)),
       site_id = COALESCE(site_id, (SELECT site_id FROM dives WHERE id = ?)),
       notes = CASE WHEN notes IS NULL OR TRIM(notes) = '' THEN (SELECT notes FROM dives WHERE id = ?) ELSE notes END,
       buddy = COALESCE(buddy, (SELECT buddy FROM dives WHERE id = ?)),
       rating = COALESCE(rating, (SELECT rating FROM dives WHERE id = ?)),
       favorite = MAX(favorite, (SELECT favorite FROM dives WHERE id = ?)),
       needs_fix = MAX(needs_fix, (SELECT needs_fix FROM dives WHERE id = ?))
     WHERE id = ?`,
    hideId,
    hideId,
    hideId,
    hideId,
    hideId,
    hideId,
    hideId,
    hideId,
    hideId,
    keepId,
  );
  await conn.runAsync('UPDATE dives SET duplicate_of = ? WHERE id = ?', keepId, hideId);
  await conn.runAsync('UPDATE dive_photos SET dive_id = ? WHERE dive_id = ?', keepId, hideId);
  notifyDataChanged();
}

export type HiddenDuplicate = { id: number; keepId: number; datetime: string | null; device: string | null; maxDepth: number | null; durationSec: number | null };

export async function listHiddenDuplicates(): Promise<HiddenDuplicate[]> {
  const conn = await getDb();
  const rows = await conn.getAllAsync<{
    id: number;
    duplicate_of: number;
    datetime: string | null;
    model: string | null;
    serial: number | null;
    name: string | null;
    max_depth: number | null;
    duration_sec: number | null;
  }>(
    `SELECT d.id, d.duplicate_of, d.datetime, dv.model, dv.serial, dv.name, d.max_depth, d.duration_sec FROM dives d
     LEFT JOIN devices dv ON dv.id = d.device_id WHERE d.duplicate_of IS NOT NULL AND d.deleted_at IS NULL ORDER BY d.datetime DESC`,
  );
  return rows.map((r) => ({
    id: r.id,
    keepId: r.duplicate_of,
    datetime: r.datetime,
    device: r.model ? deviceLabel(r) : null,
    maxDepth: r.max_depth,
    durationSec: r.duration_sec,
  }));
}

export async function restoreDuplicate(id: number): Promise<void> {
  const conn = await getDb();
  const row = await conn.getFirstAsync<{ duplicate_of: number | null }>('SELECT duplicate_of FROM dives WHERE id = ?', id);
  await conn.runAsync('UPDATE dives SET duplicate_of = NULL WHERE id = ?', id);
  if (row?.duplicate_of) await dismissDuplicate(id, row.duplicate_of);
  notifyDataChanged();
}

/** Device for dives imported from DiverLog+ files of a computer not connected to this phone. */
export async function importedDevice(serial: string, model: string | null): Promise<number> {
  const conn = await getDb();
  const bySerial = await conn.getFirstAsync<{ id: number }>('SELECT id FROM devices WHERE serial = ?', Number(serial));
  if (bySerial) return bySerial.id;
  const d = await upsertDevice(`DiveCloud ${serial}`, `Aqualung ${model ?? 'komputer'}`);
  await updateDevice(d.id, { serial: Number(serial) });
  return d.id;
}

/** Inserts a dive from a file (not from Bluetooth) with its time, GPS, site and memo. */
export async function insertImportedDive(
  deviceId: number,
  raw: RawDive,
  extra: {
    lat: number | null;
    lon: number | null;
    siteName: string | null;
    region: string | null;
    memo: string | null;
    source: string;
    country?: string | null;
    /** Site position from the world catalog (when the file had no GPS or a wrong one). */
    catalog?: { id: string; lat: number; lon: number } | null;
  },
): Promise<number | null> {
  const id = await insertDive(deviceId, raw);
  if (id === null) return null;
  if (extra.lat !== null && extra.lon !== null) await setDiveGps([id], extra.lat, extra.lon, extra.source);
  if (extra.siteName) {
    const c = extra.catalog;
    await assignSiteByName([id], { name: extra.siteName, lat: c?.lat ?? extra.lat, lon: c?.lon ?? extra.lon, region: extra.region, country: extra.country ?? null, catalogId: c?.id ?? null });
  }
  if (extra.memo) await fillNotesIfEmpty(id, extra.memo);
  return id;
}

export type GpsStatus = {
  total: number;
  withGps: number;
  missing: { id: number; datetime: string | null; maxDepth: number | null; siteName: string | null }[];
};

/** Logbook dives (as shown) with and without a position: their own GPS or their site's. */
export async function gpsStatus(): Promise<GpsStatus> {
  const conn = await getDb();
  const v = await getVisibility();
  const rows = await conn.getAllAsync<{ id: number; datetime: string | null; max_depth: number | null; site_name: string | null; has: number }>(
    `SELECT d.id, d.datetime, d.max_depth, s.name AS site_name,
            (d.lat IS NOT NULL OR s.lat IS NOT NULL) AS has
     FROM dives d LEFT JOIN sites s ON s.id = d.site_id WHERE ${visibleSql(v)} ORDER BY d.datetime DESC`,
  );
  const missing = rows.filter((r) => !r.has).map((r) => ({ id: r.id, datetime: r.datetime, maxDepth: r.max_depth, siteName: r.site_name }));
  return { total: rows.length, withGps: rows.length - missing.length, missing };
}

/** A fresh snapshot file to upload, with the number of dives in it. */
export async function snapshotForUpload(): Promise<{ file: FsFile; dives: number }> {
  const conn = await getDb();
  const file = await snapshotDatabase(conn, 'cloud');
  const n = await conn.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM dives WHERE deleted_at IS NULL');
  return { file, dives: n?.n ?? 0 };
}
