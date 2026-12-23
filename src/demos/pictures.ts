import { type Scene, TAU, disc, fillDown, glow, seeded } from './draw';

// Four still pictures, drawn in code so they are ours and add nothing to download. Each is
// made for one patch: the scan plays a colour's hue as its note and is silent in the dark,
// so the dark parts are where the rests are.

/** A rose window. The dark leads between the panes stop one note before the next is struck. */
export const roseWindow: Scene = (x, w, h) => {
  const unit = Math.min(w, h), long = Math.max(w, h), cx = w / 2, cy = h / 2, rnd = seeded(41);
  const lead = '#07060c', jewel = [352, 218, 44, 158, 274, 22, 192, 318];
  x.fillStyle = lead; x.fillRect(0, 0, w, h);
  x.lineJoin = 'round';
  const pane = (hue: number, light: number, px: number, py: number, r: number) => {
    const g = x.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0, `hsl(${hue + 8} 95% ${light + 16}%)`); g.addColorStop(1, `hsl(${hue} 88% ${light}%)`);
    x.fillStyle = g; x.fill();
    x.strokeStyle = lead; x.lineWidth = unit * 0.013; x.stroke();
  };

  // Diamond panes out to the corners.
  const dw = unit * 0.115, dh = unit * 0.17;
  for (let row = -1; row * dh / 2 < h + dh; row++) for (let col = -1; col * dw < w + dw; col++) {
    const px = col * dw + (row % 2 ? dw / 2 : 0), py = row * dh / 2;
    x.beginPath(); x.moveTo(px, py - dh / 2); x.lineTo(px + dw / 2, py); x.lineTo(px, py + dh / 2); x.lineTo(px - dw / 2, py); x.closePath();
    const far = Math.hypot(px - cx, py - cy) / long;
    pane([224, 236, 206, 262][Math.floor(rnd() * 4)] + rnd() * 10, 30 + 18 * rnd() - 14 * far, px, py, dh * 0.6);
  }

  // The rose, rings of panes from the rim in, on a dark stone ring.
  const R = unit * 0.45;
  x.fillStyle = lead; disc(x, cx, cy, R * 1.045);
  const rings = [[1, 0.8, 24], [0.78, 0.5, 12], [0.48, 0.24, 12]] as const;
  rings.forEach(([outer, inner, n], k) => {
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * TAU, a1 = ((i + 1) / n) * TAU, mid = (a0 + a1) / 2, r = R * (outer + inner) / 2;
      x.beginPath();
      if (k === 1) { // petals, a round head on a narrow foot
        const half = (a1 - a0) / 2 * R * 0.66, head = R * 0.665;
        x.arc(cx + Math.cos(mid) * head, cy + Math.sin(mid) * head, half * 0.86, mid - 1.9, mid + 1.9);
        x.lineTo(cx + Math.cos(mid) * R * inner, cy + Math.sin(mid) * R * inner);
      } else { x.arc(cx, cy, R * outer, a0, a1); x.arc(cx, cy, R * inner, a1, a0, true); }
      x.closePath();
      pane(jewel[(i * (k === 0 ? 3 : 1) + k * 2) % jewel.length], 44 + 10 * rnd(), cx + Math.cos(mid) * r, cy + Math.sin(mid) * r, R * 0.2);
      if (k === 1) { // the small light between two petals
        x.fillStyle = `hsl(${jewel[(i + 5) % jewel.length]} 95% 62%)`;
        disc(x, cx + Math.cos(a0) * R * 0.71, cy + Math.sin(a0) * R * 0.71, R * 0.05);
      }
    }
  });
  x.beginPath(); x.arc(cx, cy, R * 0.21, 0, TAU); pane(46, 58, cx, cy, R * 0.21);

  // Daylight behind it, stronger from above.
  x.globalCompositeOperation = 'soft-light';
  glow(x, cx, cy - unit * 0.2, long * 0.7, [[0, 'rgba(255,250,225,0.6)'], [0.6, 'rgba(255,240,220,0)'], [1, 'rgba(0,0,20,0)']]);
  x.globalCompositeOperation = 'source-over';
};

/** A city at night. Lit windows are the notes of a fast line, the dark walls its rests. */
export const nightCity: Scene = (x, w, h) => {
  const unit = Math.min(w, h), rnd = seeded(1977), street = h * 0.8;
  fillDown(x, w, 0, street, [[0, '#05061a'], [0.55, '#151046'], [0.85, '#4a1660'], [1, '#8a2466']]);
  glow(x, w * 0.76, h * 0.17, unit * 0.3, [[0, 'rgba(255,236,190,0.4)'], [1, 'rgba(255,220,190,0)']]);
  x.fillStyle = '#fff3cf'; disc(x, w * 0.76, h * 0.17, unit * 0.06);

  const lights = ['#ffd36b', '#ffb347', '#fff1c1', '#64e6ff', '#ff6fb1', '#8d7bff', '#7dffb0'];
  // Three rows of towers, far to near: each row larger, darker and brighter lit.
  [[0.18, 0.62, '#1d1650', 0.7, 0.014], [0.3, 0.54, '#110d35', 0.9, 0.021], [0.45, 0.42, '#090719', 1, 0.03]].forEach((row, k) => {
    const [low, vary, wall, bright, win] = row as [number, number, string, number, number];
    for (let left = -unit * 0.05 * k; left < w;) {
      const bw = unit * (0.13 + 0.1 * rnd()) * (0.8 + k * 0.2), wish = h * (0.8 - low + 0.03 - vary * rnd() * 0.62);
      // None hides the moon.
      const underMoon = Math.abs(left + bw / 2 - w * 0.76) < bw / 2 + unit * 0.08, tall = underMoon ? Math.min(wish, street - h * 0.17 - unit * 0.16) : wish, top = street - tall;
      x.fillStyle = wall; x.fillRect(left, top, bw, street - top);
      if (rnd() < 0.4) x.fillRect(left + bw * 0.46, top - unit * 0.07, unit * 0.006, unit * 0.07);
      const s = unit * win, gap = s * 1.55, own = lights[Math.floor(rnd() * lights.length)];
      const cols = Math.floor((bw - s) / gap), pad = (bw - (cols * gap - (gap - s))) / 2;
      for (let c = 0; c < cols; c++) for (let py = top + s * 1.2; py < street - s * 1.6; py += gap * 1.15) {
        if (rnd() > 0.72) continue;
        x.globalAlpha = bright * (0.65 + 0.35 * rnd());
        x.fillStyle = rnd() < 0.6 ? own : lights[Math.floor(rnd() * lights.length)];
        x.fillRect(left + pad + c * gap, py, s, s * 1.25);
      }
      x.globalAlpha = 1;
      if (k === 2 && rnd() < 0.75) { // a neon sign down the wall
        const hue = [325, 185, 50, 275, 135][Math.floor(rnd() * 5)], sx = left + bw * 0.5, sy = top + tall * 0.22, sh = Math.min(tall * 0.4, unit * 0.26), sw = unit * 0.036;
        glow(x, sx, sy + sh / 2, sh, [[0, `hsl(${hue} 100% 60% / 0.55)`], [1, `hsl(${hue} 100% 60% / 0)`]]);
        x.fillStyle = `hsl(${hue} 100% 64%)`; x.beginPath(); x.roundRect(sx - sw / 2, sy, sw, sh, sw / 2); x.fill();
      }
      left += bw + unit * (k === 2 ? 0.05 * rnd() : 0.004);
    }
  });

  // The wet street gives it all back, upside down and dim.
  x.save(); x.translate(0, street * 2); x.scale(1, -1); x.globalAlpha = 0.5;
  x.drawImage(x.canvas, 0, street - (h - street), w, h - street, 0, street - (h - street), w, h - street);
  x.restore();
  fillDown(x, w, street, h, [[0, 'rgba(8,4,30,0.1)'], [1, 'rgba(5,3,20,0.75)']]);
  for (let i = 0; i < 60; i++) {
    x.fillStyle = `${lights[i % lights.length]}${i % 3 ? '30' : '70'}`;
    x.beginPath(); x.ellipse(rnd() * w, street + (0.06 + 0.9 * rnd()) * (h - street), unit * (0.015 + 0.06 * rnd()), unit * 0.0035, 0, 0, TAU); x.fill();
  }
  x.fillStyle = '#05040f'; x.fillRect(0, street - unit * 0.004, w, unit * 0.008);
};

/** A meadow from above at dusk. Every flower a string plucks as it goes under a point. */
export const wildflowers: Scene = (x, w, h) => {
  const unit = Math.min(w, h), rnd = seeded(612);
  fillDown(x, w, 0, h, [[0, '#04191b'], [0.5, '#05231a'], [1, '#031410']]);
  x.lineCap = 'round';
  for (let i = 0; i < 900; i++) { // grass
    const gx = rnd() * w, gy = rnd() * h, len = unit * (0.03 + 0.06 * rnd()), lean = (rnd() - 0.5) * len;
    x.strokeStyle = `hsl(${130 + 45 * rnd()} 55% ${8 + 14 * rnd()}%)`; x.lineWidth = unit * 0.003;
    x.beginPath(); x.moveTo(gx, gy); x.quadraticCurveTo(gx, gy - len * 0.6, gx + lean, gy - len); x.stroke();
  }
  const kinds = [[338, 5, 82, 60], [48, 9, 96, 58], [212, 6, 88, 62], [282, 7, 78, 66], [14, 5, 94, 58], [0, 12, 0, 96], [184, 6, 75, 60]] as const;
  const flower = (fx: number, fy: number, r: number, soft: number) => {
    const [hue, petals, sat, light] = kinds[Math.floor(rnd() * kinds.length)], turn = rnd() * TAU, shade = 1 - soft * 0.45;
    for (let p = 0; p < petals; p++) {
      const a = turn + (p / petals) * TAU, wide = Math.min(0.42, 1.9 / petals) * r;
      x.save(); x.translate(fx, fy); x.rotate(a);
      const g = x.createLinearGradient(0, 0, r, 0);
      g.addColorStop(0, `hsl(${hue - 12} ${sat}% ${light * 0.6 * shade}%)`); g.addColorStop(0.55, `hsl(${hue} ${sat}% ${light * shade}%)`); g.addColorStop(1, `hsl(${hue + 6} ${sat}% ${Math.min(97, light * 1.18) * shade}%)`);
      x.fillStyle = g; x.beginPath(); x.ellipse(r * 0.56, 0, r * 0.46, wide, 0, 0, TAU); x.fill();
      x.restore();
    }
    x.fillStyle = hue === 48 ? '#7a3b12' : `hsl(46 95% ${58 * shade}%)`; disc(x, fx, fy, r * 0.2);
  };
  // Far small ones first, then the large, spread by turning down places too near another.
  const placed: [number, number, number][] = [], area = (w * h) / (unit * unit);
  for (const [count, r0, soft] of [[70, 0.02, 0.8], [34, 0.05, 0.35], [15, 0.092, 0]] as const) {
    for (let i = 0, made = 0; i < 2500 && made < count * area; i++) {
      const fx = rnd() * w, fy = rnd() * h, r = unit * r0 * (0.8 + 0.4 * rnd());
      if (placed.some(([px, py, pr]) => Math.hypot(px - fx, py - fy) < (pr + r) * 1.08)) continue;
      placed.push([fx, fy, r]); flower(fx, fy, r, soft); made++;
    }
  }
};

/** Northern lights over snow. Wide soft colour, for notes that are held and slide. */
export const aurora: Scene = (x, w, h) => {
  const unit = Math.min(w, h), rnd = seeded(68), shore = h * 0.76;
  fillDown(x, w, 0, shore, [[0, '#03061c'], [0.6, '#071a3a'], [1, '#08203a']]);
  for (let i = 0; i < 160; i++) {
    x.fillStyle = `rgba(230,240,255,${(0.3 + 0.7 * rnd()).toFixed(2)})`;
    disc(x, rnd() * w, rnd() * shore * 0.9, unit * (0.001 + 0.0025 * rnd() ** 3));
  }
  // Curtains: thin upright strips along a wandering line, bright at the foot, fading upward.
  x.globalCompositeOperation = 'lighter';
  const strip = Math.max(1, w / 500);
  for (const [base, tall, hue, top, waves, strength] of [
    [0.36, 0.4, 268, 325, [2.1, 0.5, 5.3, 1.9], 0.55],
    [0.52, 0.46, 158, 285, [1.6, 2.2, 4.1, 0.4], 0.8],
    [0.66, 0.36, 128, 178, [2.7, 4.0, 6.1, 2.8], 0.75],
  ] as const) {
    for (let px = 0; px < w; px += strip) {
      const u = px / w, foot = h * (base + 0.07 * Math.sin(u * waves[0] * 3 + waves[1]) + 0.025 * Math.sin(u * waves[2] * 3 + waves[3]));
      const fold = 0.5 + 0.5 * Math.sin(u * 37 + 5 * Math.sin(u * 6 + waves[1])), ray = 0.5 + 0.5 * Math.sin(u * 211 + 9 * Math.sin(u * 13));
      const a = strength * (0.18 + 0.62 * fold + 0.2 * ray), up = h * tall * (0.65 + 0.35 * fold);
      const g = x.createLinearGradient(0, foot + h * 0.025, 0, foot - up);
      g.addColorStop(0, `hsl(${hue} 90% 55% / 0)`); g.addColorStop(0.07, `hsl(${hue} 92% 62% / ${a.toFixed(3)})`);
      g.addColorStop(0.4, `hsl(${(hue + top) / 2} 85% 52% / ${(a * 0.5).toFixed(3)})`); g.addColorStop(1, `hsl(${top} 85% 50% / 0)`);
      x.fillStyle = g; x.fillRect(px, foot - up, strip + 0.5, up + h * 0.025);
    }
  }
  x.globalCompositeOperation = 'source-over';
  // Mountains, and the light on their snow.
  for (const [base, height, seed, snow, rock] of [[0.7, 0.13, 3, '#5fb7c9', '#123a5c'], [0.755, 0.08, 8, '#bfeedd', '#0b2440']] as const) {
    const at = (px: number) => h * base - h * height * (0.55 * Math.abs(Math.sin(px / unit * 2.3 + seed)) + 0.3 * Math.abs(Math.sin(px / unit * 5.9 + seed * 2)) + 0.08 * Math.sin(px / unit * 23 + seed));
    const g = x.createLinearGradient(0, h * (base - height), 0, h * base); g.addColorStop(0, snow); g.addColorStop(1, rock);
    x.fillStyle = g; x.beginPath(); x.moveTo(0, shore);
    for (let px = 0; px <= w + 3; px += 3) x.lineTo(px, at(px));
    x.lineTo(w + 3, shore); x.fill();
  }
  // The frozen lake holds the sky, upside down.
  x.save(); x.translate(0, shore); x.scale(1, -0.55); x.globalAlpha = 0.85;
  const deep = (h - shore) / 0.55;
  x.drawImage(x.canvas, 0, shore - deep, w, deep, 0, -deep, w, deep);
  x.restore();
  fillDown(x, w, shore, h, [[0, 'rgba(190,240,235,0.25)'], [0.15, 'rgba(10,40,70,0.15)'], [1, 'rgba(3,10,30,0.7)']]);
};
