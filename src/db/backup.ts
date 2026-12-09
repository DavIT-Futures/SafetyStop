import { Directory, File, Paths } from 'expo-file-system';
import type * as SQLite from 'expo-sqlite';

import { diag } from '@/diagnostics';

import { tr } from '@/i18n';

/**
 * Snapshots of the logbook database (dives, sites, GPS, notes, everything
 * typed by hand). Taken every day the app is used, before every schema
 * migration, before imports, full re-downloads and restores. The newest
 * KEEP snapshots stay; each can be shared (Drive, e-mail) or restored.
 */
const KEEP = 20;

export type Backup = { file: File; name: string; date: string; reason: string; size: number };

export function backupDir(): Directory {
  const dir = new Directory(Paths.document, 'backups');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

const stamp = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};

const fsPath = (uri: string) => decodeURIComponent(uri.replace(/^file:\/\//, ''));

/** Writes a consistent copy of the open database (VACUUM INTO). */
export async function snapshotDatabase(conn: SQLite.SQLiteDatabase, reason: string): Promise<File> {
  const file = new File(backupDir(), `safetystop-${stamp()}-${reason.replace(/[^a-z0-9-]/gi, '')}.db`);
  if (file.exists) file.delete();
  await conn.execAsync(`VACUUM INTO '${fsPath(file.uri).replace(/'/g, "''")}'`);
  diag('BACKUP', `Snapshot ${file.name} (${Math.round((file.size ?? 0) / 1024)} KB)`);
  prune();
  return file;
}

export function listBackups(): Backup[] {
  return backupDir()
    .list()
    .filter((x): x is File => x instanceof File && x.name.endsWith('.db'))
    .map((file) => {
      const m = /^safetystop-(\d{4}-\d{2}-\d{2})_(\d{2})(\d{2})(\d{2})-?(.*)\.db$/.exec(file.name);
      return {
        file,
        name: file.name,
        date: m ? `${m[1]}T${m[2]}:${m[3]}:${m[4]}` : '',
        reason: m?.[5] ?? '',
        size: file.size ?? 0,
      };
    })
    .sort((a, b) => b.name.localeCompare(a.name));
}

function prune() {
  for (const b of listBackups().slice(KEEP)) {
    try {
      b.file.delete();
    } catch {
      // ignore
    }
  }
}

/** True if the file starts with the SQLite header. */
export async function isSqliteFile(file: File): Promise<boolean> {
  try {
    const bytes = await file.bytes();
    return String.fromCharCode(...bytes.slice(0, 15)) === 'SQLite format 3';
  } catch {
    return false;
  }
}

/**
 * Replaces the logbook with a snapshot. The current state is saved first,
 * so a restore can always be undone. The app must reload afterwards.
 */
export async function restoreDatabase(conn: SQLite.SQLiteDatabase, source: File): Promise<void> {
  if (!(await isSqliteFile(source))) throw new Error(tr('To nie jest kopia logbooka SafetyStop.'));
  await snapshotDatabase(conn, 'before-restore');
  const target = new File(`file://${conn.databasePath}`);
  // Keep the snapshot outside the database's own files while swapping.
  const staged = new File(Paths.cache, 'restore.db');
  if (staged.exists) staged.delete();
  await source.copy(staged);
  await conn.closeAsync();
  for (const suffix of ['-wal', '-shm', '-journal']) {
    const f = new File(`file://${conn.databasePath}${suffix}`);
    if (f.exists) f.delete();
  }
  if (target.exists) target.delete();
  await staged.move(target);
  diag('BACKUP', `Restored ${source.name}`);
}
