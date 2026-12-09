/**
 * expo-sqlite (async API) on top of Node's built-in SQLite, so the app's real
 * SQL (migrations, queries, updates) runs in tests.
 */
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');

type Param = string | number | null | bigint | Uint8Array;

/** Databases by name, so a test can prepare one before the app opens it. */
export const databases = new Map<string, InstanceType<typeof DatabaseSync>>();

export function rawDatabase(name = 'safetystop.db') {
  let db = databases.get(name);
  if (!db) {
    db = new DatabaseSync(':memory:');
    databases.set(name, db);
  }
  return db;
}

const flat = (params: unknown[]): Param[] => (params.length === 1 && Array.isArray(params[0]) ? (params[0] as Param[]) : (params as Param[]));

class FakeDatabase {
  constructor(private db: InstanceType<typeof DatabaseSync>) {}
  async execAsync(sql: string) {
    // WAL makes no sense in memory; VACUUM INTO is the backup (mocked separately).
    this.db.exec(sql.replace(/PRAGMA journal_mode = WAL;/i, ''));
  }
  async getFirstAsync<T>(sql: string, ...params: unknown[]): Promise<T | null> {
    return (this.db.prepare(sql).get(...flat(params)) as T | undefined) ?? null;
  }
  async getAllAsync<T>(sql: string, ...params: unknown[]): Promise<T[]> {
    return this.db.prepare(sql).all(...flat(params)) as T[];
  }
  async runAsync(sql: string, ...params: unknown[]) {
    const r = this.db.prepare(sql).run(...flat(params));
    return { changes: Number(r.changes), lastInsertRowId: Number(r.lastInsertRowid) };
  }
  async withTransactionAsync(fn: () => Promise<void>) {
    this.db.exec('BEGIN');
    try {
      await fn();
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }
  async closeAsync() {}
}

export async function openDatabaseAsync(name: string) {
  return new FakeDatabase(rawDatabase(name));
}
