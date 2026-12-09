import { parseRawDive } from '@/dive/raw';

describe('parseRawDive', () => {
  test('a normal dive is unchanged', () => {
    const dive = { fingerprint: 'ab', datetime: '2024-01-01T10:00:00', maxDepth: 20, gasmixes: [{ o2: 21, he: 0 }], tanks: [], samples: [{ t: 0, depth: 0 }], events: [] };
    expect(parseRawDive(JSON.stringify(dive))).toEqual(dive);
  });
  test('null numbers from the native core become missing values', () => {
    const d = parseRawDive('{"fingerprint":"x","tempSurface":null,"tempMin":null,"maxDepth":12.5,"gasmixes":[{"o2":null,"he":0}],"tanks":[],"samples":[{"t":0,"depth":null,"temp":20},{"t":10,"depth":3}],"events":[]}');
    expect('tempSurface' in d && d.tempSurface !== undefined).toBe(false);
    expect(d.tempMin).toBeUndefined();
    expect(d.maxDepth).toBe(12.5);
    expect(d.gasmixes).toEqual([{ he: 0 }]);
    expect(d.samples[0]).toEqual({ t: 0, temp: 20 });
  });
  test('missing lists and broken entries are tolerated', () => {
    const d = parseRawDive('{"fingerprint":null,"samples":[null,{"depth":3},{"t":5,"depth":1}],"events":[null]}');
    expect(d.fingerprint).toBe('');
    expect(d.samples).toEqual([{ t: 5, depth: 1 }]);
    expect(d.gasmixes).toEqual([]);
    expect(d.tanks).toEqual([]);
    expect(d.events).toEqual([]);
  });
  test('invalid JSON still throws (the caller logs it)', () => {
    expect(() => parseRawDive('{')).toThrow();
  });
});
