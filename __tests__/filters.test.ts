import { countOptions } from '@/dive/filters';

describe('countOptions', () => {
  const items = ['EG', 'EG', 'MV', null, 'PL', 'PL', 'PL'];
  const of = (x: string | null) => (x ? { key: x, label: x } : null);
  test('most items first, empty values left out', () => {
    expect(countOptions(items, of)).toEqual([
      { key: 'PL', label: 'PL', count: 3 },
      { key: 'EG', label: 'EG', count: 2 },
      { key: 'MV', label: 'MV', count: 1 },
    ]);
  });
  test('years: newest first', () => expect(countOptions(['2023', '2025', '2024', '2025'], of, true).map((o) => o.key)).toEqual(['2025', '2024', '2023']));
  test('breaks count ties alphabetically by label and handles empty or null-only input', () => {
    expect(countOptions(['MV', 'EG', 'PL', 'EG', 'MV'], of)).toEqual([
      { key: 'EG', label: 'EG', count: 2 },
      { key: 'MV', label: 'MV', count: 2 },
      { key: 'PL', label: 'PL', count: 1 },
    ]);
    expect(countOptions([null, null], of)).toEqual([]);
  });
});
