/** GPS from imports checked against the site's country (Yolanda Reef, Egypt with GPS in the USA). */
import { checkImportedPlace, placeConflict, regionCountry } from '@/dive/place';

const usa = { lat: 25.08, lon: -80.45 }; // Key Largo, Florida
const yolanda = { lat: 27.7247, lon: 34.25835 };

describe('regionCountry', () => {
  test('country code wins', () => expect(regionCountry('Hurghada', 'eg')).toBe('EG'));
  test('last country name in the region', () => expect(regionCountry('Sharm El Sheikh, South Sinai, Egypt')).toBe('EG'));
  test('Polish names too', () => expect(regionCountry('Ari Atoll, Malediwy')).toBe('MV'));
  test('no country named', () => expect(regionCountry('Somewhere')).toBeNull());
});

describe('checkImportedPlace', () => {
  test('GPS in another country is dropped and the site comes from the catalog', () => {
    const p = checkImportedPlace({ siteName: 'Yolanda Reef', region: 'Sharm El Sheikh, Egypt', ...usa });
    expect(p.dropped).toBe(true);
    expect(p.lat).toBeNull();
    expect(p.cc).toBe('EG');
    expect(p.catalog?.name).toBe('Yolanda Reef');
  });
  test('right GPS stays', () => {
    const p = checkImportedPlace({ siteName: 'Yolanda Reef', region: 'Sharm El Sheikh, Egypt', lat: 27.73, lon: 34.26 });
    expect(p.dropped).toBe(false);
    expect(p.lat).toBe(27.73);
    expect(p.catalog).toBeNull();
  });
  test('no country named: GPS stays (nothing to compare with)', () => {
    expect(checkImportedPlace({ siteName: 'Yolanda Reef', region: null, ...usa }).dropped).toBe(false);
  });
  test('no GPS: catalog site in the named country', () => {
    const p = checkImportedPlace({ siteName: 'Yolanda Reef', region: 'Egypt', lat: null, lon: null });
    expect(p.catalog && Math.abs(p.catalog.lat - yolanda.lat)).toBeLessThan(0.01);
  });
});

describe('placeConflict', () => {
  test('USA GPS for an Egyptian site', () => expect(placeConflict({ ...usa, region: 'Egypt' })).toEqual({ gps: 'US', expected: 'EG' }));
  test('same country: none', () => expect(placeConflict({ ...yolanda, region: 'Egypt' })).toBeNull());
  test('missing GPS, missing country, or open-sea position returns null', () => {
    expect(placeConflict({ lat: null, lon: null, region: 'Egypt' })).toBeNull();
    expect(placeConflict({ ...usa, region: null, country: null })).toBeNull();
    expect(placeConflict({ lat: 0, lon: 0, region: 'Egypt' })).toBeNull();
  });
});
