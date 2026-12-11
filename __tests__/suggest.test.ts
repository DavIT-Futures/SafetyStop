import { splitCountry } from '@/data/catalog';
import { suggestFromName } from '@/data/suggest';

describe('splitCountry', () => {
  test.each([
    ['Manta Point Malediwy', 'MV', 'manta point'],
    ['Thistlegorm Egypt', 'EG', 'thistlegorm'],
    ['wrak w Egipcie', 'EG', 'wrak w'],
    ['Blue Hole Malta', 'MT', 'blue hole'],
    ['Hańcza', null, 'hancza'],
  ])('%p', (text, cc, rest) => expect(splitCountry(text)).toEqual({ cc, rest }));
});

describe('suggestFromName', () => {
  const none = () => null;
  test('a known site name with a country gives catalog sites in that country', () => {
    const r = suggestFromName('Thistlegorm Egipt', '', [], none);
    expect(r.cc).toBe('EG');
    expect(r.items.length).toBeGreaterThan(0);
    for (const i of r.items) if (i.kind === 'catalog') expect(i.entry.cc).toBe('EG');
    expect(r.items[0].kind === 'catalog' && r.items[0].entry.name).toMatch(/Thistlegorm/i);
  });
  test('the country can come from the region', () => {
    expect(suggestFromName('Manta Point', 'Malediwy', [], none).cc).toBe('MV');
  });
  test('my own sites match too, the current one is skipped', () => {
    const mine = [
      { id: 1, name: 'Manta Point', region: null, catalogId: null },
      { id: 2, name: 'Manta Point', region: 'Ari', catalogId: null },
    ];
    const r = suggestFromName('Manta Point', '', mine, () => 'MV', { skipSiteId: 1 });
    expect(r.items.filter((i) => i.kind === 'mine').map((i) => i.kind === 'mine' && i.site.id)).toEqual([2]);
  });
  test('only a country: no hints', () => expect(suggestFromName('Egipt', '', [], none).items).toEqual([]));
});

describe('suggestFromName fallback', () => {
  test('a name with extra words still finds a site by its distinctive word', () => {
    const r = suggestFromName('Thistlegorm drugi dzień', '', [], () => null);
    expect(r.items.some((i) => i.kind === 'catalog' && /Thistlegorm/i.test(i.entry.name))).toBe(true);
  });
});

describe('suggestFromName with other users\' sites', () => {
  const community = [
    { id: 'u1', name: 'Zakrzówek Skałki', region: 'Kraków', cc: 'PL' },
    { id: 'u2', name: 'Skałki', region: null, cc: 'HR' },
  ];
  test('they are hinted like the search box finds them, narrowed by country', () => {
    const r = suggestFromName('Zakrzówek Skałki Polska', '', [], () => null, { community });
    expect(r.items.filter((i) => i.kind === 'community').map((i) => i.kind === 'community' && i.entry.id)).toEqual(['u1']);
  });
  test('a site of theirs I already have is not repeated', () => {
    const mine = [{ id: 5, name: 'Zakrzówek Skałki', region: null, catalogId: 'u:u1' }];
    const r = suggestFromName('Zakrzówek Skałki', '', mine, () => 'PL', { community });
    expect(r.items.some((i) => i.kind === 'community' && i.entry.id === 'u1')).toBe(false);
    expect(r.items.some((i) => i.kind === 'mine')).toBe(true);
  });
});

describe('hints on the real world database', () => {
  test('„Malediwy Bathala Thila”: the country word is taken out, only Maldives sites sharing a word, best first, at most 10', () => {
    const r = suggestFromName('Malediwy Bathala Thila', '', [], () => null);
    expect(r.cc).toBe('MV');
    expect(r.rest).toBe('bathala thila');
    expect(r.items.length).toBeGreaterThan(1);
    expect(r.items.length).toBeLessThanOrEqual(10);
    for (const i of r.items) {
      expect(i.kind).toBe('catalog');
      if (i.kind === 'catalog') {
        expect(i.entry.cc).toBe('MV');
        expect(i.entry.name.toLowerCase()).toMatch(/bathala|thila/);
      }
    }
    // The distinctive word beats the generic „thila”.
    expect(r.items[0].kind === 'catalog' && r.items[0].entry.name).toMatch(/Bathala/i);
  });
  test('my site and other users\' sites with that name come first', () => {
    const mine = [{ id: 7, name: 'Bathala Thila', region: null, catalogId: null }];
    const community = [{ id: 'x', name: 'Bathala Corner', region: null, cc: 'MV' }];
    const r = suggestFromName('Malediwy Bathala Thila', '', mine, () => 'MV', { community });
    expect(r.items[0].kind).toBe('mine');
    expect(r.items.some((i) => i.kind === 'community')).toBe(true);
  });
  test('nothing shares a word: no hints', () => {
    expect(suggestFromName('Qwxyz Plmok', '', [], () => null).items).toEqual([]);
  });
});
