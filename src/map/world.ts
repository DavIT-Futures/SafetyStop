/**
 * World map data for "Mój świat": country shapes from Natural Earth (public
 * domain) already projected into SVG paths by scripts/build_world.mjs.
 */
export type WorldCountry = { cc: string; ct: string; d: string; x: number; y: number };
type WorldData = { w: number; h: number; xMax: number; yTop: number; k: number; countries: WorldCountry[] };

let data: WorldData | null = null;
export function world(): WorldData {
  data ??= require('@/data/world.json') as WorldData;
  return data;
}

const R = Math.PI / 180;

/** Natural Earth projection, the same as in scripts/build_world.mjs. Returns map units. */
export function project(lat: number, lon: number): [number, number] {
  const w = world();
  const l = lon * R;
  const p = Math.max(-57, Math.min(84, lat)) * R;
  const p2 = p * p;
  const p4 = p2 * p2;
  const x = l * (0.8707 - 0.131979 * p2 + p4 * (-0.013791 + p4 * (0.003971 * p2 - 0.001529 * p4)));
  const y = p * (1.007226 + p2 * (0.015085 + p4 * (-0.044475 + 0.028874 * p2 - 0.005916 * p4)));
  return [(x + w.xMax) * w.k, (w.yTop - y) * w.k];
}

const byCc = () => new Map(world().countries.map((c) => [c.cc, c]));
let index: Map<string, WorldCountry> | null = null;
export function worldCountry(cc: string | null | undefined): WorldCountry | null {
  if (!cc) return null;
  index ??= byCc();
  return index.get(cc.toUpperCase()) ?? null;
}

/** Continents used on the map (Antarctica is left out). */
export const CONTINENTS = ['Europe', 'Africa', 'Asia', 'Oceania', 'North America', 'South America'] as const;
/** UN member and observer states, for "X of 195 countries". */
export const COUNTRY_TOTAL = 195;
