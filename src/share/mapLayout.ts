/**
 * Pure maths for the small "where was it" maps on the dive card and in the
 * PDF: Web Mercator pixels, a zoom that shows the dive spot together with the
 * nearest island, and which 256 px tiles cover the frame.
 */

export type LatLon = { lat: number; lon: number };
export type Pt = { x: number; y: number };

export type MapFrame = {
  /** Frame size in its own units (SVG viewBox). */
  w: number;
  h: number;
  /** Where the dive spot sits in the frame, as a fraction (0.5, 0.5 = middle). */
  anchor?: Pt;
  /** Tile pixels per frame unit (2 = sharper tiles for print). */
  scale?: number;
  /** Space kept around the island so its name fits. */
  pad?: number;
  minZoom?: number;
  maxZoom?: number;
  /** Zoom when there is no island to fit (reef close-up). */
  closeZoom?: number;
};

export type MapTileRef = { z: number; x: number; y: number; left: number; top: number; size: number };

export type MapLayout = {
  z: number;
  tiles: MapTileRef[];
  dive: Pt;
  near: Pt | null;
};

/** World pixel of a position at zoom z (256 px tiles). */
export function worldPx(p: LatLon, z: number): Pt {
  const n = 256 * 2 ** z;
  const lat = Math.max(-85.05, Math.min(85.05, p.lat));
  const s = Math.sin((lat * Math.PI) / 180);
  return { x: ((p.lon + 180) / 360) * n, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n };
}

/** Distance in km. */
export function distanceKm(a: LatLon, b: LatLon): number {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * The closest zoom at which the dive spot (at the anchor) and the nearest
 * island (inside the frame, with padding) are both visible, and the tiles
 * needed for it. Without an island, or when it is too far, a reef close-up.
 */
export function layoutMap(dive: LatLon, near: LatLon | null, f: MapFrame): MapLayout {
  const scale = f.scale ?? 1;
  const anchor = f.anchor ?? { x: 0.5, y: 0.5 };
  const pad = f.pad ?? Math.min(f.w, f.h) * 0.12;
  const minZoom = f.minZoom ?? 10;
  const maxZoom = f.maxZoom ?? 16;
  const ax = anchor.x * f.w;
  const ay = anchor.y * f.h;

  const fits = (z: number) => {
    if (!near) return false;
    const a = worldPx(dive, z);
    const b = worldPx(near, z);
    const x = ax + (b.x - a.x) / scale;
    const y = ay + (b.y - a.y) / scale;
    return x >= pad && x <= f.w - pad && y >= pad && y <= f.h - pad;
  };
  let z = -1;
  for (let k = maxZoom; k >= minZoom; k--) {
    if (fits(k)) {
      z = k;
      break;
    }
  }
  const useNear = z >= 0 && near !== null;
  if (!useNear) z = f.closeZoom ?? Math.min(maxZoom, 15);

  const a = worldPx(dive, z);
  // Frame's top-left corner in world pixels.
  const ox = a.x - ax * scale;
  const oy = a.y - ay * scale;
  const n = 2 ** z;
  const tiles: MapTileRef[] = [];
  const size = 256 / scale;
  for (let ty = Math.floor(oy / 256); ty * 256 < oy + f.h * scale; ty++) {
    if (ty < 0 || ty >= n) continue;
    for (let tx = Math.floor(ox / 256); tx * 256 < ox + f.w * scale; tx++) {
      tiles.push({ z, x: ((tx % n) + n) % n, y: ty, left: (tx * 256 - ox) / scale, top: (ty * 256 - oy) / scale, size });
    }
  }
  let nearPt: Pt | null = null;
  if (useNear && near) {
    const b = worldPx(near, z);
    nearPt = { x: (b.x - ox) / scale, y: (b.y - oy) / scale };
  }
  return { z, tiles, dive: { x: ax, y: ay }, near: nearPt };
}
