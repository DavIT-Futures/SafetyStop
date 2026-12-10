import { catalogById, catalogInfo, countryCodeByName, countryName, nameScore, nearestCatalog, normalizeName, searchCatalog, sourceLabel, typeLabel } from '@/data/catalog';
import { searchWeb } from '@/data/web';

describe('normalizeName', () => {
  test.each([
    ['Hańcza', 'hancza'],
    ['  SS  Thistlegorm!! ', 'ss thistlegorm'],
    ['Żółta Łódź', 'zolta lodz'],
    ['Ras Mohammed – Shark Reef', 'ras mohammed shark reef'],
    ['', ''],
  ])('%p → %p', (a, b) => expect(normalizeName(a)).toBe(b));

  test('letters without a Unicode decomposition (ł, ø, ß) are folded too', () => {
    expect(normalizeName('Łódź')).toBe('lodz');
    expect(normalizeName('Jezioro Łęczyckie')).toBe('jezioro leczyckie');
    expect(normalizeName('Færøerne')).toBe('faeroerne');
    expect(normalizeName('Großer See')).toBe('grosser see');
  });
});

describe('nameScore', () => {
  test('identical names: 1', () => expect(nameScore('Manta Point', 'manta point')).toBe(1));
  test('a more specific catalog name still matches well', () => {
    expect(nameScore('Manta Point', 'Emmadi Giri (Manta Point)')).toBeGreaterThan(0.6);
  });
  test('words of the query missing from the candidate count against it', () => {
    expect(nameScore('Lankan Manta Point', 'Manta Point')).toBeLessThan(nameScore('Manta Point', 'Manta Point'));
    expect(nameScore('Lankan Manta Point', 'Manta Point')).toBeLessThan(0.6);
  });
  test('partly typed name', () => expect(nameScore('thistle', 'SS Thistlegorm')).toBe(0.7));
  test('nothing in common: 0', () => {
    expect(nameScore('Blue Hole', 'Thistlegorm')).toBe(0);
    expect(nameScore('', 'x')).toBe(0);
  });
  test('only generic words in common score low', () => {
    expect(nameScore('Shark Reef', 'Coral Reef')).toBeLessThan(0.4);
  });
});

describe('the bundled world catalog', () => {
  test('has many sites and Polish country names', () => {
    expect(catalogInfo().count).toBeGreaterThan(10000);
    expect(countryName('EG')).toBe('Egipt');
    expect(countryName(null)).toBeNull();
  });
  test('country codes from Polish and English names', () => {
    expect(countryCodeByName('Malediwy')).toBe('MV');
    expect(countryCodeByName('maldives')).toBe('MV');
    expect(countryCodeByName('Narnia')).toBeNull();
    expect(countryCodeByName(null)).toBeNull();
  });
  test('search finds the Thistlegorm in Egypt, near position ranks higher', () => {
    const [top] = searchCatalog('Thistlegorm');
    expect(top.item).toMatchObject({ name: 'SS Thistlegorm', cc: 'EG', type: 'w' });
    const bali = searchCatalog('Manta Point', { near: { lat: -8.7, lon: 115.5 } })[0];
    expect(bali.item.cc).toBe('ID');
    expect(bali.km).toBeLessThan(50);
    expect(searchCatalog('x')).toEqual([]);
  });
  test('nearest sites within the radius, sorted', () => {
    const near = nearestCatalog({ lat: 27.814, lon: 33.92 }, 5, 20);
    expect(near.length).toBeGreaterThan(0);
    expect(near[0].km).toBeLessThan(1);
    for (let i = 1; i < near.length; i++) expect(near[i].km - (near[i].item.diveSite ? 0.5 : 0)).toBeGreaterThanOrEqual(near[i - 1].km - (near[i - 1].item.diveSite ? 0.5 : 0));
    expect(nearestCatalog({ lat: -60, lon: -140 }, 5, 50)).toEqual([]);
  });
  test('by id and type labels', () => {
    const [top] = searchCatalog('Thistlegorm');
    expect(catalogById(top.item.id)?.name).toBe('SS Thistlegorm');
    expect(catalogById('nope')).toBeNull();
    expect(typeLabel('w')).toBe('wrak');
    expect(typeLabel('?')).toBeNull();
  });
  test('every site has a valid position and id', () => {
    const { allCatalogSites } = require('@/data/catalog');
    const bad = (allCatalogSites() as { id: string; lat: number; lon: number; cc: string }[]).filter(
      (s) => !s.id || !(Math.abs(s.lat) <= 90) || !(Math.abs(s.lon) <= 180) || (s.cc !== '' && !/^[A-Z]{2}$/.test(s.cc)),
    );
    expect(bad.slice(0, 5)).toEqual([]);
  });
});

describe('more sources', () => {
  test('Shark Tank (Hulhumalé) is found by its common names', () => {
    for (const q of ['Shark Tank', 'shark tank maldives', 'Tiger Port']) {
      const [top] = searchCatalog(q, { near: { lat: 4.17, lon: 73.5 } });
      expect(top.item).toMatchObject({ name: 'Shark Tank (Hulhumalé)', cc: 'MV' });
    }
  });
  test('Small Maagiri (North Malé) is found, also as Maagiri', () => {
    for (const q of ['Small Maagiri', 'Maagiri', 'Maa Giri']) {
      const [top] = searchCatalog(q, { near: { lat: 4.22, lon: 73.53 } });
      expect(top.item).toMatchObject({ name: 'Small Maagiri', cc: 'MV' });
    }
  });
  test('source label for sites that are not OSM dive sites', () => {
    expect(sourceLabel({ id: 'q123', diveSite: true })).toBe('Wikidata');
    expect(sourceLabel({ id: 'g123', diveSite: false })).toBe('GeoNames');
    expect(sourceLabel({ id: 'n123', diveSite: false })).toBe('OSM');
    expect(sourceLabel({ id: 'n123', diveSite: true })).toBeNull();
    expect(sourceLabel({ id: 'x1', diveSite: true })).toBeNull();
  });
  test('ids are unique', () => {
    const { allCatalogSites } = require('@/data/catalog');
    const ids = (allCatalogSites() as { id: string }[]).map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('online search (Photon)', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });
  test('parses places, drops duplicates and unnamed ones, passes the position', async () => {
    const feature = (id: number, name: string | undefined, lon: number, lat: number) => ({
      geometry: { coordinates: [lon, lat] },
      properties: { osm_type: 'N', osm_id: id, osm_key: 'natural', osm_value: 'reef', name, countrycode: 'mv', city: 'Hulhumalé' },
    });
    const calls: string[] = [];
    global.fetch = jest.fn(async (url: string) => {
      calls.push(url);
      return { ok: true, json: async () => ({ features: [feature(1, 'Shark Tank', 73.53, 4.22), feature(1, 'Shark Tank', 73.53, 4.22), feature(2, undefined, 0, 0)] }) };
    }) as unknown as typeof fetch;
    const found = await searchWeb('shark tank', { lat: 4.1, lon: 73.5 });
    expect(found).toEqual([
      { id: 'web:N1', name: 'Shark Tank', lat: 4.22, lon: 73.53, cc: 'MV', country: 'Malediwy', what: 'natural=reef', area: 'Hulhumalé' },
    ]);
    expect(calls[0]).toContain('q=shark+tank');
    expect(calls[0]).toContain('lat=4.1');
    expect(await searchWeb(' ')).toEqual([]);
  });
  test('HTTP errors are thrown', async () => {
    global.fetch = jest.fn(async () => ({ ok: false, status: 429 })) as unknown as typeof fetch;
    await expect(searchWeb('x y')).rejects.toThrow('429');
  });
});
