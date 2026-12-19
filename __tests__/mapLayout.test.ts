import { distanceKm, layoutMap, worldPx } from '@/share/mapLayout';

describe('area map layout', () => {
  const frame = { w: 240, h: 120, scale: 2 };
  // Banana Reef and Furanafushi (North Malé Atoll), about 2 km apart
  const reef = { lat: 4.2389, lon: 73.5333 };
  const island = { lat: 4.2442, lon: 73.5478 };

  it('projects like Web Mercator', () => {
    expect(worldPx({ lat: 0, lon: 0 }, 0)).toEqual({ x: 128, y: 128 });
    expect(distanceKm(reef, island)).toBeGreaterThan(1);
    expect(distanceKm(reef, island)).toBeLessThan(2);
  });

  it('zooms in as far as the reef and the island both fit', () => {
    const lay = layoutMap(reef, island, frame);
    expect(lay.near).not.toBeNull();
    const n = lay.near!;
    expect(n.x).toBeGreaterThan(0);
    expect(n.x).toBeLessThan(frame.w);
    expect(n.y).toBeGreaterThan(0);
    expect(n.y).toBeLessThan(frame.h);
    expect(layoutMap(reef, island, { ...frame, minZoom: lay.z + 1, maxZoom: lay.z + 1 }).near).toBeNull();
    expect(lay.dive).toEqual({ x: 120, y: 60 });
  });

  it('covers the whole frame with tiles', () => {
    const lay = layoutMap(reef, island, frame);
    for (const t of lay.tiles) expect(t.size).toBe(128);
    const minL = Math.min(...lay.tiles.map((t) => t.left));
    const maxR = Math.max(...lay.tiles.map((t) => t.left + t.size));
    const minT = Math.min(...lay.tiles.map((t) => t.top));
    const maxB = Math.max(...lay.tiles.map((t) => t.top + t.size));
    expect(minL).toBeLessThanOrEqual(0);
    expect(maxR).toBeGreaterThanOrEqual(frame.w);
    expect(minT).toBeLessThanOrEqual(0);
    expect(maxB).toBeGreaterThanOrEqual(frame.h);
  });

  it('shows a reef close-up when the island is too far', () => {
    const lay = layoutMap(reef, { lat: 6.5, lon: 75 }, frame);
    expect(lay.near).toBeNull();
    expect(lay.z).toBe(15);
  });
});
