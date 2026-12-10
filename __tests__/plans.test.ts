import type { SharedSite } from '@/cloud/groups';
import { planMerge } from '@/cloud/merge';
import type { ClockDive, Device, Site } from '@/db/database';
import { planDiveCloud } from '@/import/divecloudPlan';
import type { ZxuDive } from '@/import/zxu';

jest.mock('@/cloud/groups', () => ({}));
jest.mock('@/db/database', () => ({}));

const device = (p: Partial<Device>): Device => ({ id: 1, bleName: 'GD012345', model: 'Aqualung i330R', serial: null, firmware: null, lastSync: null, fingerprint: null, name: null, imported: false, ...p });
const clock = (p: Partial<ClockDive>): ClockDive => ({ id: 1, deviceId: 1, watch: '2024-05-01T10:00:00', phone: null, choice: null, durationSec: 2700, maxDepth: 20, lat: null, siteId: null, trashed: false, ...p });
const zxu = (p: Partial<ZxuDive>): ZxuDive => ({ at: '2024-05-01T12:00:00', durationSec: 2700, maxDepth: 20, siteName: null, region: null, lat: null, lon: null, memo: null, pdcNumber: null, model: 'i330R', source: 'f.zxu', serial: '209786', duid: null, ...p });

describe('planDiveCloud', () => {
  const dives = [clock({ id: 1, watch: '2024-05-01T10:00:00' }), clock({ id: 2, watch: '2024-05-01T14:00:00', durationSec: 3300, maxDepth: 14 })];

  test('known serial: files update matching dives, the rest are added', () => {
    const files = [zxu({}), zxu({ at: '2024-05-03T09:00:00', maxDepth: 30 })];
    const plan = planDiveCloud(files, dives, [device({ serial: 209786 })]);
    expect(plan.matches.map((m) => [m.diveId, m.offsetMin])).toEqual([[1, 120]]);
    expect(plan.addOwn.map((a) => [a.dive.at, a.deviceId])).toEqual([['2024-05-03T09:00:00', 1]]);
    expect(plan.other.size).toBe(0);
    expect(plan.learnSerial).toEqual([]);
  });

  test('a file of a dive in the trash is skipped, not added again as new', () => {
    const plan = planDiveCloud([zxu({})], [clock({ id: 1, trashed: true }), dives[1]], [device({ serial: 209786 })]);
    expect(plan.matches).toEqual([]);
    expect(plan.addOwn).toEqual([]);
    expect(plan.inTrash).toBe(1);
  });

  test('unknown serial that matches the main computer: learnt as its serial', () => {
    const files = [zxu({}), zxu({ at: '2024-05-01T16:00:00', durationSec: 3300, maxDepth: 14 })];
    const plan = planDiveCloud(files, dives, [device({})]);
    expect(plan.matches).toHaveLength(2);
    expect(plan.learnSerial).toEqual([{ deviceId: 1, serial: '209786' }]);
  });

  test("a buddy's computer (no matches) becomes another computer", () => {
    const files = [zxu({ serial: '777', at: '2024-06-01T10:00:00' }), zxu({ serial: '777', at: '2024-06-02T10:00:00' })];
    const plan = planDiveCloud(files, dives, [device({ serial: 209786 })]);
    expect(plan.matches).toEqual([]);
    expect(plan.addOwn).toEqual([]);
    expect(plan.other.get('777')).toHaveLength(2);
  });

  test('one logbook dive takes at most one file: the closest in time', () => {
    const files = [zxu({ at: '2024-05-01T12:00:00' }), zxu({ at: '2024-05-01T10:30:00' })];
    const plan = planDiveCloud(files, [dives[0]], [device({ serial: 209786 })]);
    expect(plan.matches).toHaveLength(1);
    expect(plan.matches[0].offsetMin).toBe(30);
    expect(plan.addOwn).toHaveLength(1);
  });

  test('share pages without a serial belong to the main computer and are never added as new dives', () => {
    const share = { at: '2024-05-01T12:00:00', durationSec: 2700, maxDepth: 20, siteName: 'X', region: null, lat: 1, lon: 2, memo: null, pdcNumber: null, model: null, source: 'share' };
    const plan = planDiveCloud([share, { ...share, at: '2025-01-01T10:00:00' }], dives, [device({})]);
    expect(plan.matches.map((m) => m.diveId)).toEqual([1]);
    expect(plan.addOwn).toEqual([]);
  });

  test('an empty logbook: own files cannot be matched, a known serial still adds them', () => {
    expect(planDiveCloud([zxu({})], [], [device({ serial: 209786 })]).addOwn).toHaveLength(1);
    expect(planDiveCloud([zxu({})], [], []).other.get('209786')).toHaveLength(1);
  });

  test('an empty logbook: the computer with most files is the own one (full dives, no download from the watch needed)', () => {
    const files = [zxu({}), zxu({ at: '2024-05-02T10:00:00' }), zxu({ serial: '777' })];
    const plan = planDiveCloud(files, [], []);
    expect(plan.ownSerial).toBe('209786');
    expect(planDiveCloud(files, dives, [device({ serial: 209786 })]).ownSerial).toBeNull();
  });
});

describe('planMerge (shared sites of friends)', () => {
  const shared = (p: Partial<SharedSite>): SharedSite => ({ id: 's', owner: 'u2', ownerName: 'Ola', isMine: false, localId: null, catalogId: null, name: 'Blue Hole', region: null, country: null, lat: 28.57, lon: 34.54, notes: null, dives: 3, updatedAt: '2024-01-01', ...p });
  const site = (p: Partial<Site>): Site => ({ id: 1, name: 'Blue Hole', region: null, country: null, catalogId: null, lat: null, lon: null, notes: null, diveCount: 1, lastDive: null, share: null, communityId: null, ...p });

  test('my site without GPS gets it from a friend', () => {
    expect(planMerge([shared({})], [site({})]).map((x) => x.kind)).toEqual(['fillGps']);
  });
  test('my site with GPS is kept as it is', () => {
    expect(planMerge([shared({})], [site({ lat: 1, lon: 1 })]).map((x) => x.kind)).toEqual(['have']);
  });
  test('names match without accents and case; catalog ids match too', () => {
    expect(planMerge([shared({ name: 'BLUE  hole!' })], [site({})])[0].kind).toBe('fillGps');
    expect(planMerge([shared({ name: 'Other', catalogId: 'n1' })], [site({ catalogId: 'n1', name: 'Mine' })])[0].kind).toBe('fillGps');
    expect(planMerge([shared({ name: 'Hańcza' })], [site({ name: 'hancza' })])[0].kind).toBe('fillGps');
  });
  test('new sites once per name, my own shared copies skipped', () => {
    const out = planMerge([shared({ name: 'A' }), shared({ name: 'a', owner: 'u3' }), shared({ name: 'B', isMine: true })], []);
    expect(out.map((x) => [x.kind, x.shared.name])).toEqual([['new', 'A']]);
  });
  test('a site shared twice is filled from the copy with GPS, once', () => {
    const out = planMerge([shared({ lat: null, lon: null, owner: 'u3' }), shared({})], [site({})]);
    expect(out.filter((x) => x.kind === 'fillGps')).toHaveLength(1);
    expect(out.find((x) => x.kind === 'fillGps')!.shared.lat).toBe(28.57);
    expect(out).toHaveLength(1);
  });
});
