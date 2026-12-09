import { catalogById, catalogInfo, countryCodeByName, countryName, nameScore, nearestCatalog, normalizeName, searchCatalog, typeLabel } from '@/data/catalog';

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
