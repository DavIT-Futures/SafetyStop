import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { isZxu, parseZxu, zxuToRawDive } from '@/import/zxu';
import { analyzeDive } from '@/dive/analysis';
import { profileThumb } from '@/dive/thumb';

const text = readFileSync(join(__dirname, 'fixtures/dive.zxu'), 'utf8');

describe('DiverLog+ .zxu', () => {
  test('recognised', () => {
    expect(isZxu(text)).toBe(true);
    expect(isZxu('  \n' + text)).toBe(true);
    expect(isZxu('<uddf>')).toBe(false);
    expect(isZxu('FSH|^~<>{}|other|')).toBe(false);
  });

  test('header: time, site, GPS, stats, memo, computer', () => {
    const z = parseZxu(text, 'dive.zxu');
    expect(z).toMatchObject({
      at: '2023-10-12T18:31:00',
      durationSec: 43 * 60,
      maxDepth: 27.127,
      siteName: 'Cyprus caves',
      region: 'Aqaba, Aqaba Governorate, Jordan',
      lat: 29.527761,
      lon: 34.97842,
      pdcNumber: 7,
      model: 'i330R',
      serial: '209786',
      duid: 'ABC-123',
      source: 'dive.zxu',
    });
    expect(z.memo).toContain('Żółw');
  });

  test('profile with comma decimals in temperature', () => {
    const z = parseZxu(text, 'dive.zxu');
    const raw = zxuToRawDive(text, z);
    expect(raw.fingerprint).toBe('zxu:ABC-123');
    expect(raw.samples).toHaveLength(7);
    expect(raw.samples[1]).toEqual({ t: 60, depth: 8.4, temp: 26.4 });
    expect(raw.tempMin).toBe(26.1);
    expect(raw.avgDepth).toBe(14.2);
    expect(raw.gasmixes).toEqual([{ o2: 32, he: 0 }]);
    // The app's analysis works on imported dives too.
    expect(analyzeDive(raw).safetyStopSec).toBeGreaterThanOrEqual(180);
    expect(profileThumb(raw).split(',')).toHaveLength(32);
  });

  test('a city equal to the country is not repeated', () => {
    const t = text.replace('CITY=[Aqaba],STATE/PROVINCE=[Aqaba Governorate],COUNTRY=[Jordan]', 'CITY=[Cyprus],STATE/PROVINCE=[],COUNTRY=[Cyprus]');
    expect(parseZxu(t, 'x').region).toBe('Cyprus');
  });

  test('GPS 0,0 means no position', () => {
    const z = parseZxu(text.replace('GPS=[29.527761,34.97842]', 'GPS=[0,0]'), 'x');
    expect(z.lat).toBeNull();
    expect(z.lon).toBeNull();
  });

  test('without EDT the duration comes from ZDH/ZDT times', () => {
    const z = parseZxu(text.replace('EDT=004300,', ''), 'x');
    expect(z.durationSec).toBe(43 * 60);
  });

  test('without DIVE_DT the start time comes from ZDH', () => {
    const z = parseZxu(text.replace('<DIVE_DT>20231012183100</DIVE_DT>', ''), 'x');
    expect(z.at).toBe('2023-10-12T18:31:00');
  });

  test('no date at all: a clear error', () => {
    const broken = text.replace('<DIVE_DT>20231012183100</DIVE_DT>', '').replace(/^ZDH.*$/m, '');
    expect(() => parseZxu(broken, 'x')).toThrow('Plik ZXU bez daty nurkowania.');
  });

  test('without a DUID the fingerprint uses serial and time; air by default', () => {
    const t = text.replace('<DUID>ABC-123</DUID>', '').replace('FO2=32,', '');
    const z = parseZxu(t, 'x');
    const raw = zxuToRawDive(t, z);
    expect(raw.fingerprint).toBe('zxu:209786_2023-10-12T18:31:00');
    expect(raw.gasmixes[0].o2).toBe(21);
  });
});
