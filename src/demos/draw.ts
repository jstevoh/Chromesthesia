// What the demo pictures and videos share (roadmap 1.41).

export type Ctx = CanvasRenderingContext2D;

/** Draws a scene over the whole w × h canvas. A video's scene is drawn at `t` seconds. */
export type Scene = (x: Ctx, w: number, h: number, t?: number) => void;

export const TAU = Math.PI * 2;

/** A small seeded generator: the same picture on every device, every time. */
export function seeded(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

export type Stops = readonly (readonly [number, string])[];

export function fillDown(x: Ctx, w: number, y0: number, y1: number, stops: Stops) {
  const g = x.createLinearGradient(0, y0, 0, y1);
  for (const [at, colour] of stops) g.addColorStop(at, colour);
  x.fillStyle = g; x.fillRect(0, y0, w, y1 - y0);
}

export function glow(x: Ctx, cx: number, cy: number, r: number, stops: Stops) {
  const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
  for (const [at, colour] of stops) g.addColorStop(at, colour);
  x.fillStyle = g; x.fillRect(cx - r, cy - r, r * 2, r * 2);
}

export function disc(x: Ctx, cx: number, cy: number, r: number) {
  x.beginPath(); x.arc(cx, cy, r, 0, TAU); x.fill();
}
