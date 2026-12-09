// Builds src/data/world.json: simplified country shapes (Natural Earth 1:50m,
// public domain) projected with the Natural Earth projection into SVG paths
// for the "Mój świat" map. Needs network and mapshaper:
//   node scripts/build_world.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const URL = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson';
const dir = mkdtempSync(join(tmpdir(), 'world-'));
const src = join(dir, 'ne50.geojson');
const simp = join(dir, 'simp.json');
writeFileSync(src, Buffer.from(await (await fetch(URL)).arrayBuffer()));
execFileSync('npx', [
  '-y', 'mapshaper@0.6', src,
  '-filter', 'CONTINENT !== "Antarctica"',
  '-each', 'cc = ISO_A2_EH !== "-99" ? ISO_A2_EH : (ISO_A2 !== "-99" ? ISO_A2 : null), ct = CONTINENT.indexOf("Seven seas") === 0 ? REGION_UN : CONTINENT, lx = LABEL_X, ly = LABEL_Y',
  '-filter-fields', 'cc,ct,lx,ly',
  '-simplify', '9%', 'keep-shapes',
  '-filter-slivers', 'min-area=20km2',
  '-o', 'precision=0.01', simp, 'format=geojson',
], { stdio: 'inherit' });

const g = JSON.parse(readFileSync(simp, 'utf8'));
const R = Math.PI / 180;
/** Natural Earth projection (Šavrič et al. 2011), radians in, unit-sphere units out. Same as src/map/world.ts. */
function natEarth(lon, lat) {
  const l = lon * R;
  const p = lat * R;
  const p2 = p * p;
  const p4 = p2 * p2;
  return [
    l * (0.8707 - 0.131979 * p2 + p4 * (-0.013791 + p4 * (0.003971 * p2 - 0.001529 * p4))),
    p * (1.007226 + p2 * (0.015085 + p4 * (-0.044475 + 0.028874 * p2 - 0.005916 * p4))),
  ];
}
const W = 1000;
const [xMax] = natEarth(180, 0);
const [, yTop] = natEarth(0, 84);
const [, yBottom] = natEarth(0, -57);
const k = W / (2 * xMax);
const H = Math.round((yTop - yBottom) * k);
const P = (lon, lat) => {
  const [x, y] = natEarth(lon, lat);
  return [Math.round((x + xMax) * k * 10) / 10, Math.round((yTop - y) * k * 10) / 10];
};

const countries = [];
for (const f of g.features) {
  const { cc, ct, lx, ly } = f.properties;
  if (!cc) continue;
  const polys = !f.geometry ? [] : f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  let d = '';
  for (const poly of polys) {
    for (const ring of poly) {
      let last = null;
      let seg = '';
      for (const [lon, lat] of ring) {
        const [x, y] = P(lon, Math.max(-57, lat));
        const s = `${x} ${y}`;
        if (s === last) continue;
        seg += (seg ? 'L' : 'M') + s;
        last = s;
      }
      if (seg.split('L').length >= 3) d += seg + 'Z';
    }
  }
  const [x, y] = P(lx, ly);
  const prev = countries.find((c) => c.cc === cc);
  if (prev) prev.d += d;
  else countries.push({ cc, ct, d, x, y });
}
const out = { w: W, h: H, xMax, yTop, k, countries };
writeFileSync('src/data/world.json', JSON.stringify(out) + '\n');
console.log(`world.json: ${countries.length} countries, ${W}×${H}, ${Math.round(JSON.stringify(out).length / 1024)} KB`);
