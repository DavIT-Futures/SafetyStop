/** Hands the result of the map picker back to the screen that opened it. */
type Handler = (pos: { lat: number; lon: number }) => void;
let handler: Handler | null = null;

export function setPickHandler(h: Handler | null): void {
  handler = h;
}

export function deliverPick(pos: { lat: number; lon: number }): void {
  handler?.(pos);
  handler = null;
}
