import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The schema migrations exactly as written in src/db/database.ts. */
export function migrations(): string[] {
  const src = readFileSync(join(__dirname, '../../src/db/database.ts'), 'utf8');
  const m = /const MIGRATIONS: string\[\] = (\[[\s\S]*?\n\]);/.exec(src);
  if (!m) throw new Error('MIGRATIONS not found in database.ts');
  // Template literals without ${} and comments: plain JavaScript.
  return new Function(`return ${m[1]};`)() as string[];
}

export type Db = typeof import('@/db/database');
export type Sqlite = typeof import('./sqlite');
