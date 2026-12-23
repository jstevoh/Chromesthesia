// The picture a first visit opens on (PLAN 24, roadmap 1.26): dusk over a lake, drawn here
// so there are no rights to clear and nothing extra to download. It is the same picture
// every time. Bright stars, sun and windows on a darker land and sky give the scanner
// notes that start and stop, and each band has its own hue, so it has its own notes.
//
// It is drawn in the shape of the screen it opens on. The app crops a picture to fill the
// screen but scans all of it, so only an uncropped one has its points on the colours heard.

const LONG_SIDE = 1600;

/** A small seeded generator: the same stars and windows on every device. */
function seeded(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Draws the demo picture at the given aspect ratio (width over height); a JPEG data URL. */
export function drawDemoPicture(aspect: number): string {
  return drawPicture(paintLake, aspect);
}

/** Any scene as a picture of the given aspect ratio; a JPEG data URL. */
export function drawPicture(paint: (x: CanvasRenderingContext2D, w: number, h: number) => void, aspect: number): string {
  const a = Math.min(3, Math.max(1 / 3, aspect || 16 / 9));
  const w = Math.round(a >= 1 ? LONG_SIDE : LONG_SIDE * a);
  const h = Math.round(a >= 1 ? LONG_SIDE / a : LONG_SIDE);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d');
  if (!x) return '';
  paint(x, w, h);
  return c.toDataURL('image/jpeg', 0.9);
}

/** Dusk over a lake, over the whole w × h canvas. */
export function paintLake(x: CanvasRenderingContext2D, w: number, h: number): void {
  const unit = Math.min(w, h), rnd = seeded(20261222);
  const horizon = h * 0.6, sunX = w * 0.6, sunY = h * 0.47, sunR = unit * 0.115;

  // Sky, dark blue overhead down to gold at the horizon.
  const sky = x.createLinearGradient(0, 0, 0, horizon);
  for (const [at, colour] of [[0, '#101a5c'], [0.28, '#3a2a9c'], [0.5, '#9a2fa8'], [0.7, '#ef4a7d'], [0.86, '#ff8a4c'], [1, '#ffd166']] as const) sky.addColorStop(at, colour);
  x.fillStyle = sky; x.fillRect(0, 0, w, horizon);

  // Stars, bigger than real ones so a scan point can land on them.
  for (let i = 0; i < 90; i++) {
    const sx = rnd() * w, sy = Math.pow(rnd(), 1.4) * h * 0.36, r = unit * (0.0018 + 0.0045 * Math.pow(rnd(), 3));
    x.fillStyle = `rgba(255, 250, 225, ${(0.95 - sy / h * 1.5).toFixed(3)})`;
    x.beginPath(); x.arc(sx, sy, r, 0, 7); x.fill();
  }

  // The sun and its glow.
  const glow = x.createRadialGradient(sunX, sunY, sunR * 0.8, sunX, sunY, sunR * 4);
  glow.addColorStop(0, 'rgba(255, 226, 140, 0.75)'); glow.addColorStop(0.35, 'rgba(255, 150, 90, 0.3)'); glow.addColorStop(1, 'rgba(255, 110, 120, 0)');
  x.fillStyle = glow; x.fillRect(0, 0, w, horizon);
  const sun = x.createLinearGradient(0, sunY - sunR, 0, sunY + sunR);
  sun.addColorStop(0, '#fffbe0'); sun.addColorStop(1, '#ffc94d');
  x.fillStyle = sun; x.beginPath(); x.arc(sunX, sunY, sunR, 0, 7); x.fill();

  // Three lines of hills, far to near.
  const hills = (base: number, height: number, waves: readonly (readonly [number, number, number])[], top: string, bottom: string) => {
    const g = x.createLinearGradient(0, base - height * 1.6, 0, horizon);
    g.addColorStop(0, top); g.addColorStop(1, bottom);
    x.fillStyle = g; x.beginPath(); x.moveTo(0, horizon);
    for (let px = 0; px < w + 4; px += 4) {
      let y = base;
      for (const [amp, freq, phase] of waves) y -= height * amp * Math.sin((px / unit) * freq + phase);
      x.lineTo(px, y);
    }
    x.lineTo(w + 4, horizon); x.fill();
  };
  hills(h * 0.5, h * 0.05, [[0.9, 3.1, 0.6], [0.4, 7.3, 2]], '#7a4fd0', '#c25fb4');
  hills(h * 0.545, h * 0.035, [[1, 4.3, 3.4], [0.35, 11, 1]], '#1f6fb0', '#2aa6b8');
  hills(h * 0.585, h * 0.022, [[1, 5.7, 1.2], [0.3, 17, 0]], '#0d5a52', '#12806a');

  // The lake: the sky turned over and deepened.
  const lake = x.createLinearGradient(0, horizon, 0, h);
  for (const [at, colour] of [[0, '#ffb35c'], [0.12, '#e5567e'], [0.35, '#7a35a8'], [0.65, '#1f4fa8'], [1, '#0b6f86']] as const) lake.addColorStop(at, colour);
  x.fillStyle = lake; x.fillRect(0, horizon, w, h - horizon);

  // Ripples across it, longer and further apart towards the shore we stand on.
  for (let i = 0; i < 150; i++) {
    const d = rnd(), y = horizon + d * (h - horizon), len = unit * (0.03 + 0.16 * d) * (0.5 + rnd());
    x.fillStyle = rnd() < 0.5 ? 'rgba(120, 235, 225, 0.28)' : 'rgba(20, 20, 90, 0.25)';
    x.beginPath(); x.ellipse(rnd() * w, y, len, unit * (0.0012 + 0.0035 * d), 0, 0, 7); x.fill();
  }
  // The sun's path on the water.
  for (let i = 0; i < 26; i++) {
    const d = (i + 0.5) / 26, y = horizon + Math.pow(d, 1.25) * (h - horizon) * 0.92;
    const half = sunR * (0.95 - 0.35 * d) * (0.55 + 0.6 * rnd());
    x.fillStyle = `rgba(255, ${Math.round(225 - 60 * d)}, ${Math.round(140 - 40 * d)}, ${(0.95 - 0.5 * d).toFixed(3)})`;
    x.beginPath(); x.ellipse(sunX + (rnd() - 0.5) * sunR * 0.5, y, half, unit * (0.003 + 0.006 * d), 0, 0, 7); x.fill();
  }

  // A village on the near shore, its windows lit, with their light on the water.
  for (let i = 0; i < 22; i++) {
    const vx = w * (0.06 + 0.36 * rnd()), vy = horizon - h * (0.004 + 0.012 * rnd()), s = unit * (0.004 + 0.004 * rnd());
    x.fillStyle = ['#ffe9a8', '#ffd27a', '#b8fff0'][i % 3];
    x.fillRect(vx, vy - s, s, s * 1.3);
    x.globalAlpha = 0.35; x.fillRect(vx, horizon + h * 0.006, s, h * (0.02 + 0.04 * rnd())); x.globalAlpha = 1;
  }
}
