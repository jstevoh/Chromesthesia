import { type Ctx, type Scene, TAU, disc, fillDown, glow, seeded } from './draw';

// Three moving scenes. The app ships them as short video files (scripts/demo-films.mjs
// draws them frame by frame from here), and draws one frame itself for the menu. Everything
// goes round a whole number of times in LOOP seconds, so the end meets the beginning.

export const LOOP = 12;

const wrap = (v: number) => v - Math.floor(v);

/** Paper lanterns rising off a river. Small lights far apart: a bell for each. */
export const lanterns: Scene = (x, w, h, t = 0) => {
  const unit = Math.min(w, h), rnd = seeded(808), at = t / LOOP, river = h * 0.84;
  fillDown(x, w, 0, river, [[0, '#04061c'], [0.6, '#0d1240'], [1, '#33174f']]);
  for (let i = 0; i < 70; i++) { // stars, a few of them twinkling
    const twinkle = 0.55 + 0.45 * Math.sin(TAU * (at * (1 + i % 3) + rnd()));
    x.fillStyle = `rgba(215,225,255,${(0.6 * twinkle).toFixed(3)})`; disc(x, rnd() * w, rnd() * river * 0.8, unit * 0.0022);
  }
  fillDown(x, w, river, h, [[0, '#2b1547'], [1, '#070820']]);
  const hues = [32, 44, 18, 345, 38, 190, 280, 52];
  const n = Math.round(15 + 9 * Math.max(w, h) / unit);
  const all = Array.from({ length: n }, (_, i) => {
    const near = (i + 0.5) / n, trips = near > 0.7 ? 2 : 1;
    return {
      size: unit * (0.022 + 0.062 * near * near), hue: hues[i % hues.length], near,
      x: w * wrap(i * 0.618 + 0.04 * rnd()) + unit * 0.03 * Math.sin(TAU * (at + rnd())),
      y: (1.12 - 1.24 * wrap(rnd() + at * trips)) * h, sway: 0.09 * Math.sin(TAU * (at * 2 + rnd())), flicker: 0.94 + 0.06 * Math.sin(TAU * (at * 7 + rnd())),
    };
  });
  // Their light on the water, below each one.
  x.globalCompositeOperation = 'lighter';
  for (const l of all) for (let k = 0; k < 4; k++) {
    const ry = river + (h - river) * (0.12 + 0.24 * k + 0.04 * Math.sin(TAU * (at * 2 + k * 0.3 + l.near)));
    x.fillStyle = `hsl(${l.hue} 95% 58% / ${(0.3 * l.flicker * (0.3 + l.near) * (1 - k * 0.2)).toFixed(3)})`;
    x.beginPath(); x.ellipse(l.x, ry, l.size * (1.2 + 0.3 * k), unit * 0.005, 0, 0, TAU); x.fill();
  }
  for (const l of all) glow(x, l.x, l.y, l.size * 3.2, [[0, `hsl(${l.hue} 100% 55% / ${(0.42 * l.flicker).toFixed(3)})`], [1, `hsl(${l.hue} 100% 50% / 0)`]]);
  x.globalCompositeOperation = 'source-over';
  for (const l of all) {
    const s = l.size;
    x.save(); x.translate(l.x, l.y); x.rotate(l.sway);
    const g = x.createRadialGradient(0, s * 0.45, 0, 0, 0, s * 1.35);
    g.addColorStop(0, `hsl(${l.hue + 14} 100% ${86 * l.flicker}%)`); g.addColorStop(0.45, `hsl(${l.hue + 4} 100% 64%)`); g.addColorStop(1, `hsl(${l.hue - 10} 92% 44%)`);
    x.fillStyle = g; x.beginPath();
    x.moveTo(-s * 0.55, s); x.quadraticCurveTo(-s * 1.05, -s * 0.3, -s * 0.6, -s * 0.95);
    x.quadraticCurveTo(0, -s * 1.25, s * 0.6, -s * 0.95); x.quadraticCurveTo(s * 1.05, -s * 0.3, s * 0.55, s); x.closePath(); x.fill();
    x.fillStyle = 'rgba(70,20,10,0.55)'; x.fillRect(-s * 0.55, s * 0.93, s * 1.1, s * 0.1);
    x.restore();
  }
};

/** A fish whose body lies along `path`, the way it has just swum; `head` is where on it the head is. */
function koi(x: Ctx, size: number, path: (u: number) => readonly [number, number], head: number, way: number, beat: number, back: string, patches: string) {
  const n = 26, spine: { x: number; y: number; a: number; r: number }[] = [];
  for (let i = 0, along = head; i < n; i++) {
    const u = i / (n - 1), p = path(along), q = path(along - way * 0.001), dx = q[0] - p[0], dy = q[1] - p[1], a = Math.atan2(dy, dx);
    const swing = Math.sin(TAU * (beat - u * 0.9)) * size * 0.13 * u * u;
    spine.push({ x: p[0] - Math.sin(a) * swing, y: p[1] + Math.cos(a) * swing, a, r: size * 0.2 * Math.min(1, u * 6 + 0.45) ** 0.6 * (1 - u) ** 0.75 + size * 0.012 });
    along -= way * 0.001 * (size / (n - 1)) / Math.hypot(dx, dy); // the same distance each time, however fast it swims here
  }
  const body = (dx: number, dy: number) => {
    const nose = spine[0];
    x.beginPath(); x.arc(nose.x + dx, nose.y + dy, nose.r, nose.a - Math.PI / 2, nose.a + Math.PI / 2, true);
    for (const s of spine) x.lineTo(s.x - Math.sin(s.a) * s.r + dx, s.y + Math.cos(s.a) * s.r + dy);
    [...spine].reverse().forEach(s => x.lineTo(s.x + Math.sin(s.a) * s.r + dx, s.y - Math.cos(s.a) * s.r + dy));
    x.closePath();
  };
  x.fillStyle = 'rgba(0,8,16,0.35)'; body(size * 0.12, size * 0.2); x.fill();
  const fin = (i: number, side: number, len: number, open: number) => {
    const s = spine[i];
    x.save(); x.translate(s.x - Math.sin(s.a) * s.r * side * 0.8, s.y + Math.cos(s.a) * s.r * side * 0.8); x.rotate(s.a + side * open);
    x.beginPath(); x.ellipse(len * 0.5, 0, len * 0.55, len * 0.22, 0, 0, TAU); x.fill(); x.restore();
  };
  x.fillStyle = back; x.globalAlpha = 0.75;
  const flap = 0.12 * Math.sin(TAU * beat);
  fin(6, 1, size * 0.34, 0.85 + flap); fin(6, -1, size * 0.34, 0.85 + flap); fin(n - 1, 1, size * 0.36, 0.3 + flap); fin(n - 1, -1, size * 0.36, 0.3 - flap);
  x.globalAlpha = 1; body(0, 0); x.fill();
  x.save(); x.clip(); x.fillStyle = patches;
  for (const [i, r] of [[3, 0.17], [9, 0.2], [15, 0.15], [20, 0.1]] as const) { const s = spine[i], side = i % 2 ? 0.5 : -0.4; disc(x, s.x - Math.sin(s.a) * s.r * side, s.y + Math.cos(s.a) * s.r * side, size * r); }
  x.restore();
}

/** Koi in a dark pond. Each one passing under a point is a soft low knock. */
export const koiPond: Scene = (x, w, h, t = 0) => {
  const unit = Math.min(w, h), rnd = seeded(5150), at = t / LOOP;
  x.fillStyle = '#04202b'; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 9; i++) { // slow light in the water
    const a = rnd() * TAU, px = w * rnd() + unit * 0.12 * Math.cos(TAU * at + a), py = h * rnd() + unit * 0.12 * Math.sin(TAU * at + a);
    glow(x, px, py, unit * 0.42, [[0, 'rgba(12,92,98,0.4)'], [1, 'rgba(8,70,84,0)']]);
  }
  const coats = [['#ff7a2b', '#fff3df'], ['#fff6ea', '#f0442a'], ['#ffc53d', '#ff8a1f'], ['#fdf3f0', '#ff5d3a'], ['#9fd3ff', '#3d6fe0'], ['#ff5a45', '#ffe9d6'], ['#ffe08a', '#fffdf5']];
  coats.forEach(([back, patches], i) => {
    // A closed loop through the pond, once or twice a film, each fish its own way round.
    const way = i % 2 ? 1 : -1, laps = i === 2 ? 2 : 1, size = unit * (0.25 + 0.05 * (i % 3)), off = i / coats.length + 0.07 * rnd();
    const cx = w * (0.5 + 0.13 * Math.sin(i * 2.4)), cy = h * (0.5 + 0.1 * Math.cos(i * 1.7)), rx = w * (0.24 + 0.05 * (i % 4)), ry = h * (0.24 + 0.05 * ((i * 2 + 1) % 4)), lean = 0.5 * Math.sin(i * 2);
    const path = (u: number) => [cx + rx * Math.cos(TAU * u + lean), cy + ry * Math.sin(TAU * u)] as const;
    koi(x, size, path, way * at * laps + off, way, at * 12 + i * 0.37, back, patches);
  });
  // Lily pads and two flowers near the edges, turning a little.
  for (const [px, py, r, turn, bloom] of [[0.06, 0.12, 0.13, 0.4, 0], [0.2, 0.04, 0.09, 2, 0], [0.93, 0.9, 0.15, 3.6, 1], [0.78, 0.98, 0.1, 5, 0], [0.96, 0.62, 0.07, 1.2, 0], [0.04, 0.8, 0.1, 5.6, 2]] as const) {
    const cx = w * px, cy = h * py, R = unit * r, a = turn + 0.06 * Math.sin(TAU * at + turn);
    x.fillStyle = 'rgba(0,8,14,0.4)'; disc(x, cx + R * 0.1, cy + R * 0.16, R);
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, R); g.addColorStop(0, '#3fae5c'); g.addColorStop(1, '#14694a');
    x.fillStyle = g; x.beginPath(); x.moveTo(cx, cy); x.arc(cx, cy, R, a, a + TAU - 0.45); x.closePath(); x.fill();
    if (bloom) for (let ring = 0; ring < 2; ring++) for (let p = 0; p < 8; p++) {
      const pa = a + (p + ring / 2) / 8 * TAU, d = R * (0.36 - 0.15 * ring);
      x.fillStyle = `hsl(${bloom === 1 ? 325 : 48} 90% ${68 + 14 * ring}%)`;
      x.beginPath(); x.ellipse(cx + Math.cos(pa) * d, cy + Math.sin(pa) * d, R * 0.26, R * 0.11, pa, 0, TAU); x.fill();
    }
  }
  // Rings where something touched the water.
  for (let i = 0; i < 5; i++) {
    const cx = w * (0.15 + 0.7 * rnd()), cy = h * (0.15 + 0.7 * rnd()), life = wrap(at * 2 + i / 5);
    x.strokeStyle = `rgba(190,245,240,${(0.4 * (1 - life) ** 1.5 * Math.min(1, life * 8)).toFixed(3)})`; x.lineWidth = unit * 0.005;
    for (const k of [1, 0.6]) { x.beginPath(); x.arc(cx, cy, unit * 0.2 * life * k, 0, TAU); x.stroke(); }
  }
};

/** Lava lamp. Slow blobs that meet and part, for chords that open and close. */
export const lavaLamp: Scene = (x, w, h, t = 0) => {
  const at = t / LOOP, unit = Math.min(w, h), rnd = seeded(303);
  const colours = [[255, 86, 60], [255, 170, 50], [240, 60, 150], [120, 80, 255], [40, 200, 220], [255, 214, 90]];
  const blobs = Array.from({ length: 11 }, (_, i) => {
    const laps = i % 4 === 3 ? 2 : 1, ph = rnd(), r = unit * (0.1 + 0.085 * rnd());
    return {
      x: w * (0.5 + 0.43 * Math.sin(i * 2.399 + 0.35 * Math.sin(TAU * (at + rnd())))), y: h * (0.5 - 0.5 * Math.cos(TAU * (at * laps + ph))) * 0.94 + h * 0.03,
      r2: r * r, c: colours[i % colours.length],
    };
  });
  // Drawn pixel by pixel: how much of every blob is felt here decides wax or oil.
  const img = x.createImageData(w, h), d = img.data;
  for (let py = 0, o = 0; py < h; py++) for (let px = 0; px < w; px++, o += 4) {
    let f = 0, sum = 0, r = 0, g = 0, b = 0;
    for (const m of blobs) {
      const dx = px - m.x, dy = py - m.y, v = m.r2 / (dx * dx + dy * dy + m.r2 * 0.15), v2 = v * v * v;
      f += v; sum += v2; r += v2 * m.c[0]; g += v2 * m.c[1]; b += v2 * m.c[2];
    }
    const edge = Math.min(1, Math.max(0, (f - 1.55) / 0.12)), wax = edge * edge * (3 - 2 * edge);
    const lit = 0.72 + 0.28 * Math.min(1, (f - 1.55) / 2.2), down = py / h, near = Math.min(1, f / 1.55) ** 3 * 0.16;
    const oil = [20 + 34 * down, 8 + 6 * down, 46 + 14 * down];
    d[o] = oil[0] * (1 - wax) + (r / sum) * (wax * lit + (1 - wax) * near);
    d[o + 1] = oil[1] * (1 - wax) + (g / sum) * (wax * lit + (1 - wax) * near);
    d[o + 2] = oil[2] * (1 - wax) + (b / sum) * (wax * lit + (1 - wax) * near);
    d[o + 3] = 255;
  }
  x.putImageData(img, 0, 0);
};
