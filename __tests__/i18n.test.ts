import en from '@/i18n/en.json';

type I18n = typeof import('@/i18n');

/** Loads the i18n module as if the phone was set to `lang`. */
function load(lang: 'pl' | 'en'): I18n {
  process.env.TEST_LANG = lang;
  let mod!: I18n;
  jest.isolateModules(() => {
    mod = require('@/i18n');
  });
  delete process.env.TEST_LANG;
  return mod;
}

describe('Polish', () => {
  const { tr, plural, lang } = load('pl');
  test('language', () => expect(lang).toBe('pl'));
  test('tr returns the Polish text and fills placeholders', () => {
    expect(tr('Brak daty')).toBe('Brak daty');
    expect(tr('{h} h {m} min', { h: 2, m: 5 })).toBe('2 h 5 min');
    expect(tr('{a} i {a}', { a: 'x' })).toBe('x i x');
  });
  test('unknown placeholders stay, null and undefined become empty', () => {
    expect(tr('{a}{b}', { a: 1 })).toBe('1{b}');
    expect(tr('[{a}]', { a: null })).toBe('[]');
    expect(tr('[{a}]', { a: undefined })).toBe('[]');
  });
  test.each([
    [1, 'nurkowanie'],
    [2, 'nurkowania'],
    [4, 'nurkowania'],
    [5, 'nurkowań'],
    [0, 'nurkowań'],
    [11, 'nurkowań'],
    [12, 'nurkowań'],
    [14, 'nurkowań'],
    [21, 'nurkowań'],
    [22, 'nurkowania'],
    [104, 'nurkowania'],
    [112, 'nurkowań'],
    [1002, 'nurkowania'],
  ])('plural(%p) = %p', (n, word) => {
    expect(plural(n, 'nurkowanie', 'nurkowania', 'nurkowań')).toBe(word);
  });
});

describe('English', () => {
  const { tr, plural, lang } = load('en');
  test('language', () => expect(lang).toBe('en'));
  test('tr translates through en.json', () => {
    expect(tr('Brak daty')).toBe((en as Record<string, string>)['Brak daty']);
    expect(tr('{h} h {m} min', { h: 1, m: 2 })).toBe('1 h 2 min');
  });
  test('a text without translation falls back to Polish', () => {
    expect(tr('Zupełnie nowy tekst bez tłumaczenia')).toBe('Zupełnie nowy tekst bez tłumaczenia');
  });
  test('plural uses singular for 1 and plural otherwise', () => {
    expect(plural(1, 'kot', 'koty', 'kotów')).toBe('kot');
    expect(plural(3, 'kot', 'koty', 'kotów')).toBe('kotów');
    expect(plural(0, 'kot', 'koty', 'kotów')).toBe('kotów');
  });
});

describe('en.json', () => {
  const entries = Object.entries(en as Record<string, string>);
  const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

  test('has translations', () => expect(entries.length).toBeGreaterThan(100));
  test('no empty translation', () => {
    expect(entries.filter(([, v]) => !v.trim()).map(([k]) => k)).toEqual([]);
  });
  test('every translation keeps the same {placeholders}', () => {
    expect(entries.filter(([k, v]) => vars(k).join() !== vars(v).join()).map(([k]) => k)).toEqual([]);
  });
  test('leading and trailing spaces and line breaks are kept (texts are glued together)', () => {
    const edge = (s: string) => [/^\s/.test(s), /\s$/.test(s)].join();
    expect(entries.filter(([k, v]) => edge(k) !== edge(v)).map(([k]) => k)).toEqual([]);
  });
  test('no Polish letters left in English texts', () => {
    // Place names (Kraków, Hańcza) are fine; whole Polish words are not.
    const polishWords = /\b(nurkowanie|nurkowania|miejsce|miejsca|brak|zapisz|usuń|kopia)\b/i;
    expect(entries.filter(([, v]) => polishWords.test(v)).map(([k]) => k)).toEqual([]);
  });
});
