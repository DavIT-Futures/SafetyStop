import { matchFixes, parseImport, parseSubsurface, parseTimeline, parseUddf, toWall, type Fix } from '@/import/gpsImport';

describe('toWall: any timestamp → local wall-clock time', () => {
  test('local time without zone stays as is', () => {
    expect(toWall('2024-03-01T10:00:00', null)).toBe('2024-03-01T10:00:00');
    expect(toWall('2024-03-01 10:00', null)).toBe('2024-03-01T10:00:00');
  });
  test('an explicit offset is the local time already', () => {
    expect(toWall('2024-03-01T10:00:00.000+05:00', 73.5)).toBe('2024-03-01T10:00:00');
  });
  test('UTC is moved by the longitude (15° per hour)', () => {
    expect(toWall('2024-03-01T05:00:00Z', 73.5)).toBe('2024-03-01T10:00:00');
    expect(toWall('2024-03-01T05:00:00.123Z', -90)).toBe('2024-02-29T23:00:00');
    expect(toWall('2024-03-01T05:00:00Z', null)).toBe('2024-03-01T05:00:00');
  });
  test('a known offset in minutes wins over the longitude', () => {
    expect(toWall('2024-03-01T05:00:00Z', 73.5, 330)).toBe('2024-03-01T10:30:00');
    expect(toWall('2024-03-01T10:00:00+05:00', 0, 60)).toBe('2024-03-01T06:00:00');
  });
  test('epoch seconds and milliseconds', () => {
    const ms = Date.UTC(2024, 2, 1, 5, 0, 0);
    expect(toWall(ms, 0)).toBe('2024-03-01T05:00:00');
    expect(toWall(String(ms), 30)).toBe('2024-03-01T07:00:00');
    expect(toWall(ms / 1000, null, 60)).toBe('2024-03-01T06:00:00');
  });
  test('garbage: null', () => {
    expect(toWall('yesterday', null)).toBeNull();
    expect(toWall('', null)).toBeNull();
  });
});

describe('Google Timeline', () => {
  test('Android on-device export (semanticSegments)', () => {
    const json = {
      semanticSegments: [
        {
          startTime: '2024-03-01T09:00:00.000+05:00',
          endTime: '2024-03-01T11:00:00.000+05:00',
          startTimeTimezoneUtcOffsetMinutes: 300,
          timelinePath: [
            { point: '4.2799°, 73.5571°', time: '2024-03-01T09:15:00.000+05:00' },
            { point: '4.3000°, 73.6000°', time: '2024-03-01T09:45:00.000+05:00' },
          ],
        },
        { startTime: '2024-03-01T12:00:00.000+05:00', endTime: '2024-03-01T13:00:00.000+05:00', visit: { topCandidate: { placeLocation: { latLng: '4.1755°, 73.5093°' } } } },
      ],
      rawSignals: [{ position: { LatLng: '4.2°, 73.5°', timestamp: '2024-03-01T04:00:00.000Z' } }],
    };
    const fixes = parseTimeline(json);
    expect(fixes.map((f) => [f.at, f.lat])).toEqual([
      ['2024-03-01T09:00:00', 4.2],
      ['2024-03-01T09:15:00', 4.2799],
      ['2024-03-01T09:45:00', 4.3],
      ['2024-03-01T12:00:00', 4.1755],
      ['2024-03-01T13:00:00', 4.1755],
    ]);
  });

  test('Takeout Records.json (E7 coordinates, UTC)', () => {
    const fixes = parseTimeline({ locations: [{ latitudeE7: 272000000, longitudeE7: 339000000, timestamp: '2024-03-01T08:00:00Z' }] });
    expect(fixes).toEqual([{ at: '2024-03-01T10:00:00', lat: 27.2, lon: 33.9 }]);
  });

  test('iPhone export (geo: strings, durationMinutesOffsetFromStartTime)', () => {
    const fixes = parseTimeline([
      { startTime: '2024-03-01T09:00:00+02:00', endTime: '2024-03-01T10:00:00+02:00', timelinePath: [{ point: 'geo:27.1,33.8', durationMinutesOffsetFromStartTime: '30' }] },
      { startTime: '2024-03-01T11:00:00+02:00', endTime: '2024-03-01T12:00:00+02:00', activity: { start: 'geo:27.0,33.7', end: 'geo:27.3,33.9' } },
    ]);
    expect(fixes).toContainEqual({ at: '2024-03-01T09:30:00', lat: 27.1, lon: 33.8 });
    expect(fixes).toContainEqual({ at: '2024-03-01T11:00:00', lat: 27, lon: 33.7 });
    expect(fixes).toContainEqual({ at: '2024-03-01T12:00:00', lat: 27.3, lon: 33.9 });
  });

  test('duplicates removed, invalid positions ignored', () => {
    const fixes = parseTimeline([
      { point: '4.2°, 73.5°', time: '2024-03-01T09:00:00+05:00' },
      { point: '4.2°, 73.5°', time: '2024-03-01T09:00:00+05:00' },
      { point: '0°, 0°', time: '2024-03-01T09:00:00+05:00' },
      { point: '95°, 10°', time: '2024-03-01T09:00:00+05:00' },
      { point: '4.2°, 73.5°' },
    ]);
    expect(fixes).toHaveLength(1);
  });
});

const UDDF = `<?xml version="1.0"?>
<uddf version="3.2.0">
 <divesite>
  <site id="s1"><name>SS Thistlegorm</name><geography><location>Sha'ab Ali</location><country>Egypt</country><latitude>27.8141</latitude><longitude>33.9200</longitude></geography></site>
  <site id="s2"><name>Tom &amp; Jerry</name></site>
 </divesite>
 <profiledata><repetitiongroup>
  <dive id="d1"><informationbeforedive><link ref="s1"/><datetime>2024-03-01T09:30:00</datetime></informationbeforedive></dive>
  <dive id="d2"><informationbeforedive><link ref="buddy1"/><link ref="s2"/><datetime>2024-03-01T14:00</datetime></informationbeforedive></dive>
  <dive id="d3"><informationbeforedive><datetime>2024-03-02T09:00:00</datetime></informationbeforedive></dive>
 </repetitiongroup></profiledata>
</uddf>`;

describe('UDDF', () => {
  test('dives with their sites', () => {
    expect(parseUddf(UDDF)).toEqual([
      { at: '2024-03-01T09:30:00', lat: 27.8141, lon: 33.92, siteName: 'SS Thistlegorm', region: "Sha'ab Ali, Egypt", isDive: true },
      { at: '2024-03-01T14:00:00', lat: null, lon: null, siteName: 'Tom & Jerry', region: null, isDive: true },
    ]);
  });
  test('detected by parseImport', () => {
    const p = parseImport(UDDF, 'export.uddf');
    expect(p.kind).toBe('uddf');
    expect(p.fixes).toHaveLength(2);
  });
});

describe('Subsurface XML', () => {
  const XML = `<divelog program='subsurface' version='3'>
<divesites>
<site uuid='0a1b2c' name='Hańcza' gps='54.263 22.811'/>
<site uuid='ffff' name='Bez GPS'/>
</divesites>
<dives>
<dive number='1' divesiteid='00a1b2c' date='2023-08-01' time='10:15:00' duration='45:00 min'><cylinder/></dive>
<dive number='2' date='2015-06-01' time='09:00:00'><location gps='45.0 13.5'>Pula</location></dive>
<dive number='3' date='2015-06-02'></dive>
<dive number='4' divesiteid='ffff' date='2015-06-03' time='09:00:00'></dive>
</dives></divelog>`;
  test('new sites with uuid and old <location gps>', () => {
    expect(parseSubsurface(XML)).toEqual([
      { at: '2023-08-01T10:15:00', lat: 54.263, lon: 22.811, siteName: 'Hańcza', isDive: true },
      { at: '2015-06-01T09:00:00', lat: 45, lon: 13.5, siteName: 'Pula', isDive: true },
      { at: '2015-06-03T09:00:00', lat: null, lon: null, siteName: 'Bez GPS', isDive: true },
    ]);
  });
  test('detected by content or .ssrf name', () => {
    expect(parseImport(XML, 'x.xml').kind).toBe('subsurface');
    expect(parseImport('<?xml version="1.0"?><x/>', 'log.ssrf').kind).toBe('subsurface');
  });
});

describe('parseImport errors', () => {
  test('broken JSON', () => {
    expect(() => parseImport('{"semanticSegments": [', 'Timeline.json')).toThrow('Plik JSON jest uszkodzony albo niepełny.');
  });
  test('a DiverLog DL7 file explains what to do', () => {
    expect(() => parseImport('FSH|^~<>{}|ZXU|', 'dive.zxu')).toThrow(/DL7\/ZXU/);
  });
  test('unknown format', () => {
    expect(() => parseImport('hello', 'a.txt')).toThrow(/Nieznany format/);
  });
  test('timeline JSON', () => {
    expect(parseImport('[]', 'Timeline.json')).toEqual({ kind: 'timeline', label: 'Oś czasu Google', fixes: [] });
  });
});

describe('matchFixes', () => {
  const dives = [
    { id: 1, datetime: '2024-03-01T09:00:00', durationSec: 3600, lat: null, siteId: null },
    { id: 2, datetime: '2024-03-01T14:00:00', durationSec: 3000, lat: null, siteId: null },
    { id: 3, datetime: null, durationSec: 3000, lat: null, siteId: null },
    { id: 4, datetime: '2024-03-05T09:00:00', durationSec: 3000, lat: null, siteId: null },
  ];
  const fix = (at: string, extra: Partial<Fix> = {}): Fix => ({ at, lat: 1, lon: 2, ...extra });

  test('a phone position during the dive is 0 minutes off; the closest wins', () => {
    const m = matchFixes(dives, [fix('2024-03-01T08:00:00', { lat: 5 }), fix('2024-03-01T09:30:00', { lat: 6 }), fix('2024-03-01T15:30:00', { lat: 7 })]);
    expect(m.map((x) => [x.diveId, x.fix.lat, x.minutesOff])).toEqual([
      [1, 6, 0],
      [2, 7, 40],
    ]);
  });
  test('outside the tolerance: no match', () => {
    expect(matchFixes(dives, [fix('2024-03-01T06:00:00')], 90)).toEqual([]);
    expect(matchFixes(dives, [fix('2024-03-01T06:00:00')], 180).map((x) => x.diveId)).toEqual([1]);
  });
  test('dive records from other logs must start within 15 minutes', () => {
    const m = matchFixes(dives, [fix('2024-03-01T09:10:00', { isDive: true }), fix('2024-03-01T14:20:00', { isDive: true })]);
    expect(m.map((x) => [x.diveId, x.minutesOff])).toEqual([[1, 10]]);
  });
  test('no fixes or unparsable times', () => {
    expect(matchFixes(dives, [])).toEqual([]);
    expect(matchFixes(dives, [fix('not a time')])).toEqual([]);
  });
  test('many fixes: binary search finds the right ones', () => {
    const many: Fix[] = [];
    for (let i = 0; i < 5000; i++) many.push(fix(new Date(Date.UTC(2024, 1, 1) + i * 60000 * 10).toISOString().slice(0, 19), { lat: i }));
    const m = matchFixes(dives, many);
    expect(m.find((x) => x.diveId === 4)?.minutesOff).toBe(0);
  });
});
