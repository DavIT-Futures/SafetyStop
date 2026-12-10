/**
 * Community sites: what is shared, what stays private, and choosing nearby
 * places (my sites, the catalog and sites from other users).
 */
import type { Db } from './helpers/dbTest';

jest.mock('expo-sqlite', () => require('./helpers/sqlite'));
jest.mock('@/db/backup', () => ({
  snapshotDatabase: jest.fn(async () => ({ name: 'snap.db' })),
  listBackups: jest.fn(() => []),
  restoreDatabase: jest.fn(async () => undefined),
}));
jest.mock('@/diagnostics', () => ({ diag: jest.fn() }));
jest.mock('@/cloud/cloud', () => ({ cloud: () => null }));

let db: Db;
let community: typeof import('@/cloud/community');

beforeEach(() => {
  jest.resetModules();
  db = require('@/db/database');
  community = require('@/cloud/community');
});

describe('communityProblem', () => {
  test('a normal site is fine', () => {
    expect(community.communityProblem({ name: 'Blue Hole', lat: 28.57, lon: 34.54 })).toBeNull();
  });
  test('junk is refused before it leaves the phone', () => {
    expect(community.communityProblem({ name: 'Blue Hole', lat: null, lon: null })).not.toBeNull();
    expect(community.communityProblem({ name: 'x', lat: 1, lon: 1 })).not.toBeNull();
    expect(community.communityProblem({ name: '12345', lat: 1, lon: 1 })).not.toBeNull();
    expect(community.communityProblem({ name: 'Buy at www.spam.com', lat: 1, lon: 1 })).not.toBeNull();
    expect(community.communityProblem({ name: 'Null Island', lat: 0, lon: 0 })).not.toBeNull();
  });
});

describe('sharing choice', () => {
  test('saving keeps the choice unless a new one is given', async () => {
    const id = await db.saveSite({ name: 'Rafa', region: null, lat: 1, lon: 1, notes: 'moje', share: true });
    await db.saveSite({ id, name: 'Rafa 2', region: null, lat: 1, lon: 1, notes: 'moje' });
    expect((await db.getSite(id))?.share).toBe(1);
    await db.saveSite({ id, name: 'Rafa 2', region: null, lat: 1, lon: 1, notes: 'moje', share: false });
    expect((await db.getSite(id))?.share).toBe(0);
  });

  test('"show all" shares only my undecided sites with GPS, not catalog ones nor ones I refused', async () => {
    const undecided = await db.saveSite({ name: 'A', region: null, lat: 1, lon: 1, notes: null });
    const noGps = await db.saveSite({ name: 'B', region: null, lat: null, lon: null, notes: null });
    const refused = await db.saveSite({ name: 'C', region: null, lat: 1, lon: 1, notes: null, share: false });
    const fromCatalog = await db.saveSite({ name: 'D', region: null, lat: 1, lon: 1, notes: null, catalogId: 'n1' });
    expect(await community.shareAllMine()).toBe(1);
    expect((await db.getSite(undecided))?.share).toBe(1);
    expect((await db.getSite(noGps))?.share).toBeNull();
    expect((await db.getSite(refused))?.share).toBe(0);
    expect((await db.getSite(fromCatalog))?.share).toBeNull();
  });

  test('taking a community site adds a new private site and never changes mine', async () => {
    const mine = await db.saveSite({ name: 'Blue Hole', region: 'moje', lat: 2, lon: 2, notes: 'ręcznie' });
    const s = { id: 'abc', name: 'Blue Hole', region: 'Dahab', cc: 'EG', lat: 28.57, lon: 34.54 };
    const taken = await community.adoptCommunitySite(s);
    expect(taken).not.toBe(mine);
    expect(await community.adoptCommunitySite(s)).toBe(taken);
    const site = await db.getSite(taken);
    expect(site).toMatchObject({ catalogId: 'u:abc', share: 0, lat: 28.57 });
    expect(await db.getSite(mine)).toMatchObject({ name: 'Blue Hole', region: 'moje', lat: 2, notes: 'ręcznie' });
  });
});

describe('nearbyChoices', () => {
  test('mixes my sites, the catalog and users, closest first, without ones I already took', async () => {
    const { nearbyChoices } = require('@/data/nearby') as typeof import('@/data/nearby');
    const id = await db.saveSite({ name: 'Moja', region: null, lat: 4.1755, lon: 73.5093, notes: null });
    await db.saveSite({ name: 'Wzięta', region: null, lat: 4.2, lon: 73.5, notes: null, catalogId: 'u:taken' });
    const sites = await db.listSites();
    const users = [
      { id: 'near', name: 'Users reef', region: null, cc: 'MV', lat: 4.18, lon: 73.51 },
      { id: 'taken', name: 'Taken', region: null, cc: 'MV', lat: 4.176, lon: 73.51 },
    ];
    const pos = { lat: 4.1755, lon: 73.5093 };
    const list = nearbyChoices(pos, sites, users, { limit: 54, maxKm: 150 });
    expect(list[0]).toMatchObject({ kind: 'mine', site: { id } });
    expect(list.some((c) => c.kind === 'community' && c.entry.id === 'near')).toBe(true);
    expect(list.some((c) => c.kind === 'community' && c.entry.id === 'taken')).toBe(false);
    expect(list.some((c) => c.kind === 'catalog')).toBe(true);
    expect(list.length).toBeLessThanOrEqual(54);
    const kms = list.map((c) => c.km ?? 0);
    expect([...kms].sort((a, b) => a - b)).toEqual(kms);
    expect(nearbyChoices(pos, sites, users, { limit: 54, maxKm: 150, withMine: false }).some((c) => c.kind === 'mine')).toBe(false);
  });
});
