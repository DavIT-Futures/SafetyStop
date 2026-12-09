import type { RawDive } from '@modules/dive-computer';

/** Points of a list thumbnail: enough for the shape, tiny to store and draw. */
const POINTS = 32;

/**
 * Compact profile for the logbook list: depths (0–99, relative to the dive's
 * maximum) at evenly spaced times, deepest point of each slice, comma separated.
 */
export function profileThumb(dive: RawDive): string {
  const samples = dive.samples.filter((s) => s.depth !== undefined);
  if (samples.length < 2) return '';
  const end = samples[samples.length - 1].t || 1;
  const max = samples.reduce((m, s) => Math.max(m, s.depth!), 0.1);
  const out = new Array<number>(POINTS).fill(0);
  // Deepest sample of each time slice...
  for (const s of samples) {
    const i = Math.min(POINTS - 1, Math.floor((s.t / end) * POINTS));
    out[i] = Math.max(out[i], s.depth!);
  }
  // ...or, for slices without a sample (sparse logs), the depth interpolated at its middle.
  let j = 0;
  for (let i = 0; i < POINTS; i++) {
    const t = ((i + 0.5) / POINTS) * end;
    while (j < samples.length - 2 && samples[j + 1].t < t) j++;
    const a = samples[j];
    const b = samples[j + 1];
    const k = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 0;
    out[i] = Math.max(out[i], a.depth! + (b.depth! - a.depth!) * k);
  }
  return out.map((d) => Math.round((d / max) * 99)).join(',');
}

/** SVG area path of a thumbnail in a width × height box, starting and ending at the surface. */
export function thumbPath(thumb: string, width: number, height: number): string {
  const depths = thumb.split(',').map(Number);
  if (depths.length < 2) return '';
  const dx = width / (depths.length + 1);
  const y = (d: number) => ((d / 99) * (height - 1.5) + 0.5).toFixed(1);
  let path = 'M0 0.5';
  depths.forEach((d, i) => (path += `L${((i + 1) * dx).toFixed(1)} ${y(d)}`));
  return `${path}L${width} 0.5Z`;
}
