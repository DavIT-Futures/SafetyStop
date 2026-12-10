/** Real DiveCloud files (downloaded by probe.mjs) saved into an empty logbook with the app's own code. Prints counts only. */
import { appendFileSync, existsSync, readdirSync, readFileSync } from 'node:fs';

jest.mock('expo-sqlite', () => require('../../__tests__/helpers/sqlite'));
jest.mock('@/db/backup', () => ({ snapshotDatabase: jest.fn(async () => ({ name: 'snap.db' })), listBackups: jest.fn(() => []), restoreDatabase: jest.fn(async () => undefined) }));
jest.mock('@/diagnostics', () => ({ diag: jest.fn() }));
jest.mock('@/location', () => ({ getPosition: jest.fn(async () => null) }));
jest.mock('expo-location', () => ({ geocodeAsync: jest.fn(async () => []) }));

const dir = process.env.PROBE_FILES ?? '';
const say = (s: string) => {
  console.log(s);
  appendFileSync('probe-out/report.md', '\n\n' + s);
};

(existsSync(dir) ? test : test.skip)('real DiveCloud files into an empty logbook', async () => {
  const db = require('@/db/database') as typeof import('@/db/database');
  const apply = require('@/import/apply') as typeof import('@/import/apply');
  const { parseZxu, isZxu } = require('@/import/zxu') as typeof import('@/import/zxu');
  const { planDiveCloud, mergeFound, diveKey } = require('@/import/divecloudPlan') as typeof import('@/import/divecloudPlan');
  const { fileInfo } = require('@/import/divecloudSync') as typeof import('@/import/divecloudSync');
  const found = new Map<string, import('@/import/divecloud').DiveCloudDive>();
  const texts = new Map<string, string>();
  let bad = 0;
  for (const f of readdirSync(dir)) {
    const text = readFileSync(`${dir}/${f}`, 'utf8');
    if (!isZxu(text)) { bad++; continue; }
    try {
      const name = f.replace(/\.\d+\.txt$/, '');
      const z = parseZxu(text, name);
      if (!z.serial) z.serial = fileInfo(name).serial;
      texts.set(diveKey(z), text);
      mergeFound(found, [z]);
    } catch (e) {
      bad++;
      say(`Parse error ${f}: ${(e as Error).message}`);
    }
  }
  const dives = [...found.values()];
  const plan = planDiveCloud(dives, await db.listClockDives(), await db.listDevices());
  const r = await apply.applyDiveCloudPlan(plan, new Map(dives.map((d) => [d as import('@/import/zxu').ZxuDive, texts.get(diveKey(d))!])));
  const stats = await db.getStats();
  const withProfile = (await db.listDives()).length;
  say(`SAVE TEST: files ${readdirSync(dir).length}, unreadable ${bad}, dives ${dives.length}, own serial ${plan.ownSerial}, added own ${r.addedOwn}, other ${r.addedOther}, logbook shows ${stats.dives} (list ${withProfile}), with GPS ${r.gps}`);
  expect(r.addedOwn + r.addedOther).toBe(dives.length);
  expect(stats.dives).toBe(dives.length);
});
