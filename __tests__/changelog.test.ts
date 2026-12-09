import app from '../app.json';
import changelog from '@/data/changelog.json';
import { APP_VERSION, RELEASES } from '@/version';

const v = (s: string) => s.split('.').map(Number);
const cmp = (a: string, b: string) => {
  const [x, y] = [v(a), v(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
};

describe('changelog.json (in-app changelog, CHANGELOG.md, README)', () => {
  test('current is the newest release, listed first', () => {
    expect(APP_VERSION).toBe(changelog.current);
    expect(RELEASES[0].version).toBe(APP_VERSION);
    for (const r of RELEASES) expect(cmp(RELEASES[0].version, r.version)).toBeGreaterThanOrEqual(0);
  });
  test('versions are unique and well formed', () => {
    const versions = RELEASES.map((r) => r.version);
    expect(new Set(versions).size).toBe(versions.length);
    expect(versions.filter((x) => !/^\d+\.\d+\.\d+$/.test(x))).toEqual([]);
  });
  test('each release has a date, a kind and Polish text', () => {
    for (const r of RELEASES) {
      expect(r.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(['update', 'build']).toContain(r.kind);
      expect(r.title.trim()).not.toBe('');
      expect(r.features.length).toBeGreaterThan(0);
    }
  });
  test('recent releases have English text with the same number of points', () => {
    for (const r of RELEASES.slice(0, 10)) {
      expect(r.title_en?.trim()).toBeTruthy();
      expect(r.features_en?.length).toBe(r.features.length);
    }
  });
  test('the newest native build matches app.json', () => {
    const build = RELEASES.find((r) => r.kind === 'build')!;
    expect(build.version).toBe(app.expo.version);
    expect(Number(app.expo.android.versionCode)).toBe(build.build);
    expect(String(app.expo.ios.buildNumber)).toBe(String(build.build));
  });
  test('an update only follows a build of the same major.minor or later', () => {
    const build = RELEASES.find((r) => r.kind === 'build')!;
    expect(cmp(APP_VERSION, build.version)).toBeGreaterThanOrEqual(0);
  });
});
