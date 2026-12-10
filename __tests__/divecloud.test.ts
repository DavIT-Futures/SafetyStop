import { formatOffset, htmlFromMht, isDiveCloudPage, matchDiveCloud, parseDiveCloud, type DiveCloudDive } from '@/import/divecloud';
import { candidateLinks, diveFromPage, divesFromJson, fileInfo, isDownloadUrl, jsonShape, linksInHtml } from '@/import/divecloudSync';

const page = (rows: Record<string, string>) =>
  `<html><head><title>DiveCloud</title></head><body><!-- <td>Dive Date,Time</td><td>01/01/1999 01:00</td> --><table>${Object.entries(rows)
    .map(([k, v]) => `<tr><td class="label">${k}</td><td>${v}</td></tr>`)
    .join('')}</table><footer>divecloud.net</footer></body></html>`;

const SHARE = page({
  'Dive Date,Time': '10/12/2023 06:31 PM',
  'Elapsed Dive Time': '0:43:00',
  'Max. Depth': '89.0 ft',
  'Dive Site': 'Cyprus caves &amp; reef',
  Latitude: '29.527761',
  Longitude: '34.97842',
  City: 'Aqaba',
  Country: 'Jordan',
  'Dive Memo': 'Murena',
  'PDC Dive#': '7',
  'PDC Model': 'i330R',
});

describe('DiveCloud share page', () => {
  test('recognised', () => {
    expect(isDiveCloudPage(SHARE)).toBe(true);
    expect(isDiveCloudPage('<html>PDC Model</html>')).toBe(false);
  });

  test('parsed (US date, 12 h clock, feet)', () => {
    const d = parseDiveCloud(SHARE, 'share');
    expect(d).toMatchObject({
      at: '2023-10-12T18:31:00',
      durationSec: 43 * 60,
      siteName: 'Cyprus caves & reef',
      region: 'Aqaba, Jordan',
      lat: 29.527761,
      lon: 34.97842,
      memo: 'Murena',
      pdcNumber: 7,
      model: 'i330R',
    });
    expect(d.maxDepth).toBeCloseTo(27.13, 2);
  });

  test('12 AM is midnight, 12 PM is noon', () => {
    expect(parseDiveCloud(page({ 'Dive Date, Time': '1/2/2024 12:05 AM', 'PDC Model': 'x' }), 's').at).toBe('2024-01-02T00:05:00');
    expect(parseDiveCloud(page({ 'Dive Date, Time': '1/2/2024 12:05 PM', 'PDC Model': 'x' }), 's').at).toBe('2024-01-02T12:05:00');
  });

  test('a first number over 12 is the day (European order)', () => {
    expect(parseDiveCloud(page({ 'Dive Date,Time': '25/12/2023 09:00', 'PDC Model': 'x' }), 's').at).toBe('2023-12-25T09:00:00');
  });

  test('metres, mm:ss, and 0/0 GPS', () => {
    const d = parseDiveCloud(page({ 'Dive Date,Time': '1/2/2024 10:00', 'Max. Depth': '18.3 m', 'Dive Time': '45:30', Latitude: '0', Longitude: '0' }), 's');
    expect(d.maxDepth).toBe(18.3);
    expect(d.durationSec).toBe(45 * 60 + 30);
    expect(d.lat).toBeNull();
  });

  test('the commented-out row is ignored and a page without date throws', () => {
    expect(() => parseDiveCloud(page({ 'PDC Model': 'i330R' }), 's')).toThrow('Na stronie DiveCloud nie ma daty nurkowania.');
  });

  test('diveFromPage returns null for other pages', () => {
    expect(diveFromPage('<html>hello</html>', 'u')).toBeNull();
    expect(diveFromPage(SHARE, 'u')?.siteName).toBe('Cyprus caves & reef');
    expect(diveFromPage('<html>Latitude</html>', 'u')).toBeNull();
  });
});

describe('saved .mht page', () => {
  const mht = [
    'MIME-Version: 1.0',
    'Content-Type: multipart/related; type="text/html"; boundary="----MultipartBoundary--abc"',
    '',
    '------MultipartBoundary--abc',
    'Content-Type: text/html',
    'Content-Transfer-Encoding: quoted-printable',
    '',
    '<html><td>Dive Site</td><td>Ma=C5=82a Zatoka =3D raj</td><td>Long=',
    'itude</td><td>1</td></html>',
    '------MultipartBoundary--abc--',
  ].join('\r\n');
  test('quoted-printable HTML with UTF-8 is decoded', () => {
    const html = htmlFromMht(mht);
    expect(html).toContain('Mała Zatoka = raj');
    expect(html).toContain('<td>Longitude</td>');
  });
  test('base64 part', () => {
    const b64 = Buffer.from('<p>Żaba</p>', 'utf8').toString('base64');
    const m = mht.replace('quoted-printable', 'base64').replace(/<html>[\s\S]*<\/html>/, b64);
    expect(htmlFromMht(m)).toBe('<p>Żaba</p>');
  });
  test('plain HTML is returned as is', () => {
    expect(htmlFromMht('<html>x</html>')).toBe('<html>x</html>');
  });
});

describe('matchDiveCloud', () => {
  const dc = (p: Partial<DiveCloudDive>): DiveCloudDive => ({ at: '2024-05-01T12:00:00', durationSec: 2700, maxDepth: 20, siteName: null, region: null, lat: null, lon: null, memo: null, pdcNumber: null, model: null, source: 's', ...p });
  const dives = [
    { id: 1, watch: '2024-05-01T10:00:00', durationSec: 2700, maxDepth: 20.2 },
    { id: 2, watch: '2024-05-01T14:00:00', durationSec: 3000, maxDepth: 12 },
    { id: 3, watch: '2024-05-03T10:00:00', durationSec: 2700, maxDepth: 20 },
  ];
  test('finds the dive with the same duration and depth despite a 2 h clock difference', () => {
    expect(matchDiveCloud(dc({}), dives)).toEqual({ dive: expect.anything(), diveId: 1, watch: '2024-05-01T10:00:00', offsetMin: 120 });
  });
  test('nothing when depth or duration differ', () => {
    expect(matchDiveCloud(dc({ maxDepth: 25 }), dives)).toBeNull();
    expect(matchDiveCloud(dc({ durationSec: 4000 }), dives)).toBeNull();
  });
  test('nothing more than 26 h away', () => {
    expect(matchDiveCloud(dc({ at: '2024-06-01T12:00:00' }), dives)).toBeNull();
  });
  test('nothing to compare: no match', () => {
    expect(matchDiveCloud(dc({ durationSec: null, maxDepth: null }), dives)).toBeNull();
  });
});

describe('formatOffset', () => {
  test.each([
    [0, '0 min'],
    [0.4, '0 min'],
    [240, '+4 h'],
    [-35, '−35 min'],
    [330, '+5 h 30 min'],
    [-61, '−1 h 1 min'],
  ])('%p → %p', (min, text) => expect(formatOffset(min)).toBe(text));
});

describe('DiveCloud account sync helpers', () => {
  test('fileInfo reads serial, time and number from a file name', () => {
    expect(fileInfo('7168_209786_20261207094300_5.zxu')).toEqual({ serial: '209786', at: '2026-12-07T09:43:00', no: 5 });
    expect(fileInfo('photo.jpg')).toEqual({ serial: null, at: null, no: null });
  });

  test('candidateLinks: only DiveCloud pages, never anything that changes the account', () => {
    const links = candidateLinks([
      'https://divecloud.net/dives/123',
      'https://divecloud.net/dives/123#top',
      'https://www.divecloud.net/logbook?page=2',
      'https://divecloud.net/dives/123/delete',
      'https://divecloud.net/dives/123/edit',
      'https://divecloud.net/logout',
      'https://divecloud.net/shares/AbC123',
      'https://divecloud.net/shares/AbC123/share',
      'https://evil.example/dives/1',
      'not a url',
      'https://divecloud.net/img/a.png',
    ]);
    expect(links).toEqual(['https://divecloud.net/dives/123', 'https://www.divecloud.net/logbook?page=2', 'https://divecloud.net/shares/AbC123']);
  });

  test('linksInHtml resolves relative links', () => {
    expect(linksInHtml('<a href="/dives/9?x=1&amp;y=2">x</a><a href="#">y</a>', 'https://divecloud.net/logbook')).toEqual(['https://divecloud.net/dives/9?x=1&y=2']);
  });

  test('isDownloadUrl', () => {
    expect(isDownloadUrl('https://divecloud.net/files/a.zxu')).toBe(true);
    expect(isDownloadUrl('https://divecloud.net/download?id=1')).toBe(true);
    expect(isDownloadUrl('https://divecloud.net/login?next=download')).toBe(false);
    expect(isDownloadUrl('https://divecloud.net/dives/1')).toBe(false);
  });

  test('divesFromJson finds dive-like objects anywhere', () => {
    const json = JSON.stringify({
      data: {
        items: [
          { dive_date: '2024-05-01', dive_time: '9:05', duration: '0:45:10', max_depth: '21.5', site_name: 'Ras Mohammed', lat: 27.73, lng: 34.25, country: 'Egypt', dive_no: 12 },
          { datetime: '05/02/2024 14:00', elapsed: 2400, latitude: 0, longitude: 0, location: 'Pool' },
          { title: 'not a dive', lat: 1, lng: 2 },
        ],
      },
    });
    const dives = divesFromJson(json, 'json');
    expect(dives).toHaveLength(2);
    expect(dives[0]).toMatchObject({ at: '2024-05-01T09:05:00', durationSec: 2710, maxDepth: 21.5, siteName: 'Ras Mohammed', region: 'Egypt', lat: 27.73, lon: 34.25, pdcNumber: 12 });
    expect(dives[1]).toMatchObject({ at: '2024-05-02T14:00:00', durationSec: 2400, lat: null, siteName: 'Pool' });
    expect(divesFromJson('{broken', 'x')).toEqual([]);
  });

  test('duration in minutes when small', () => {
    expect(divesFromJson(JSON.stringify([{ date: '2024-01-01 10:00', duration: 45, lat: 1, lon: 1 }]), 'x')[0].durationSec).toBe(2700);
  });

  test('jsonShape lists keys, or the start of non-JSON text', () => {
    expect(jsonShape('{"a":{"b":[{"c":1}]}}')).toBe('a,b,c');
    expect(jsonShape('<html>')).toBe('<html>');
  });
});

describe('in-page "Download all" (HOOK_JS)', () => {
  /** Runs HOOK_JS against a fake page: file rows, and a server where only the direct link without ALL/ works. */
  function page(rowNames: string[], serve: (url: string) => string | null = (url) => (/\/dir\/[^/]+\.zxu$/.test(url) ? 'FSH|x' : null)) {
    const { HOOK_JS } = require('@/import/divecloudSync') as typeof import('@/import/divecloudSync');
    const posts: { type: string; [k: string]: unknown }[] = [];
    const net = { active: 0, peak: 0, calls: 0 };
    const w: Record<string, unknown> = { ReactNativeWebView: { postMessage: (s: string) => posts.push(JSON.parse(s)) } };
    const fetch = (url: string) => {
      net.calls++;
      net.peak = Math.max(net.peak, ++net.active);
      return new Promise((resolve) =>
        setTimeout(() => {
          net.active--;
          const body = serve(url);
          resolve({ ok: body !== null, status: body !== null ? 200 : 404, arrayBuffer: async () => new TextEncoder().encode(body ?? '').buffer });
        }, 2),
      );
    };
    const li = (name: string) => ({ getAttribute: (a: string) => (a === 'name' ? name : a === 'fpath' ? '/dir/ALL/' : null), id: '' });
    const doc = { addEventListener() {}, querySelectorAll: () => rowNames.map(li) };
    class Xhr {}
    (Xhr.prototype as unknown as Record<string, unknown>).open = () => {};
    (Xhr.prototype as unknown as Record<string, unknown>).send = () => {};
    w.fetch = fetch;
    w.location = { origin: 'https://d', href: 'https://d/' };
    new Function('window', 'document', 'XMLHttpRequest', 'HTMLFormElement', 'HTMLIFrameElement', 'location', 'fetch', HOOK_JS)(w, doc, Xhr, class {}, class {}, w.location, fetch);
    return { w: w as Record<string, (...a: unknown[]) => void>, posts, net };
  }
  const settle = () => new Promise((r) => setTimeout(r, 300));

  test('downloads every file on the list plus the known ones, a few at a time, and says when it is done', async () => {
    const names = Array.from({ length: 30 }, (_, i) => `${i}.zxu`);
    const { w, posts, net } = page(names.slice(5));
    w.__ssStartAll(names.slice(0, 10).map((name) => ({ name, fpath: '/dir/ALL/' })), 6);
    await settle();
    expect((posts.find((p) => p.type === 'zxuStart')!.items as unknown[]).length).toBe(30);
    expect(posts.filter((p) => p.type === 'zxu' && p.files).map((p) => p.name).sort()).toEqual([...names].sort());
    expect(posts.find((p) => p.type === 'zxuEnd')).toEqual({ type: 'zxuEnd', stopped: false, left: [] });
    expect(net.peak).toBeLessThanOrEqual(6);
    expect(net.peak).toBeGreaterThan(1);
    // The failing link is tried only until one way works.
    expect(net.calls).toBeLessThan(40);
  });

  test('with no file list it says so (the app then reads the dive pages)', async () => {
    const { w, posts } = page([]);
    w.__ssStartAll([], 6);
    await settle();
    expect(posts).toEqual([{ type: 'zxuNone' }]);
  });

  test('a learned request that is not the file download is dropped: the app asks for one download by hand', async () => {
    const names = ['0.zxu', '1.zxu', '2.zxu'];
    const { w, posts } = page(names, (url) => (url.includes('export') ? '<html>list</html>' : null));
    w.__ssDl = { kind: 'xhr', method: 'GET', url: 'https://d/export?f=0.zxu', body: '' } as never;
    w.__ssStartAll([], 2);
    await settle();
    expect(posts.filter((p) => p.type === 'zxu')).toEqual([]);
    expect(String(posts.find((p) => p.type === 'dlerr')!.error)).toContain('wrong template');
    const end = posts.find((p) => p.type === 'zxuEnd')!;
    expect(end.stopped).toBe(true);
    expect((end.left as string[]).sort()).toEqual(names);
    expect(w.__ssDl).toBeNull();
  });
});
