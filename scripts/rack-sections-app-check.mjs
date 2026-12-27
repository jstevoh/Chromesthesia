// In-app check for Rack voices in the drone and the sequencer (PLAN 27, roadmap 1.52):
// serves a built dist/ in headless Chromium and checks that
//   - every Rack drone and sequence sounds, as loud as the plain ones, without clipping, and no
//     drone peaks over 0.75 on its bus with Drone Gain at 100 % (as in check:drone), in 16 s of
//     each; check:rack-drones-peak plays the loudest moment of each
//   - what is heard comes from the Rack: with its worklet unplugged the section is silent
//   - a plain preset brings the oscillators back and leaves the Rack silent
//   - the drone's Spread LFO reaches the Rack's pitch, and turning it off lets the notes go
//   - at 390 and 1440 px the panel sets the voices and dials, fits, and is 44 px tall
//   node scripts/rack-sections-app-check.mjs [distDir] [--shots dir] [--wav dir]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2), opt = n => (args.includes(n) ? args[args.indexOf(n) + 1] : null), shots = opt('--shots'), wavs = opt('--wav');
const dir = path.resolve(args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--')) || 'dist');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const srv = http.createServer((q, s) => {
  let p = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(dir, 'index.html');
  s.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(s);
}).listen(0);
const url = `http://localhost:${srv.address().port}/`;
const src = fs.readFileSync(new URL('../src/rack/sections.ts', import.meta.url), 'utf8');
const RACK = { drone: [...src.matchAll(/^  drone\('([^']+)'/gm)].map(m => m[1]), sequencer: [...src.matchAll(/^  \{ name: '([^']+)'/gm)].map(m => m[1]) };
const PLAIN = { drone: ['Deep Space', 'Angelic Choir', 'Solar Wind', 'Northern Lights'], sequencer: ['Minimal Pulse', 'Acid Rain', 'Techno Pulse', 'Crystalline Arp', 'Music Box'] };
if (RACK.drone.length < 5 || RACK.sequencer.length < 5) throw new Error('the Rack presets were not found');

const fails = [];
const expect = (ok, what) => { if (!ok) fails.push(what); return ok ? 'ok  ' : 'FAIL'; };

// Meters, on the audio thread, what reaches the speakers: K-weighted power (BS.1770) and
// peak of every 2048 samples. Keeps the Rack's nodes, to unplug one or meter it alone.
const hook = () => {
  let seed = 7919; Math.random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const w = window.__w = { rows: {}, banks: [], bent: 0, keep: false, pcm: [] };
  const code = `registerProcessor('meter', class extends AudioWorkletProcessor {
    constructor() { super(); this.z = [[0,0,0,0,0,0], [0,0,0,0,0,0]]; this.s = 0; this.p = 0; this.n = 0; this.k = []; }
    process([input]) {
      const sr = sampleRate, f0 = 1681.97, K = Math.tan(Math.PI * f0 / sr), Vh = 1.58486, Vb = 1.25872, Q = 0.70718, a0 = 1 + K / Q + K * K;
      const b = [(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0];
      const H = Math.tan(Math.PI * 38.135 / sr), q = 0.50033, h0 = 1 + H / q + H * H, h1 = 2 * (H * H - 1) / h0, h2 = (1 - H / q + H * H) / h0;
      for (let c = 0; c < 2; c++) { const x = input[c] ?? input[0], z = this.z[c]; for (let i = 0; i < 128; i++) {
        const v = x ? x[i] : 0; if (Math.abs(v) > this.p) this.p = Math.abs(v);
        const u = v - b[3] * z[0] - b[4] * z[1], y = b[0] * u + b[1] * z[0] + b[2] * z[1]; z[1] = z[0]; z[0] = u;
        const o = y - h1 * z[2] - h2 * z[3], r = o - 2 * z[2] + z[3]; z[3] = z[2]; z[2] = o; this.s += r * r;
      } }
      this.k.push(...(input.length ? input : [new Float32Array(128)]).slice(0, 1).map(a => a.slice()), (input[1] ?? input[0] ?? new Float32Array(128)).slice());
      if ((this.n += 128) >= 2048) { this.port.postMessage([this.s / this.n, this.p, this.k]); this.s = this.p = this.n = 0; this.k = []; }
      return true;
    } });`;
  const post = MessagePort.prototype.postMessage; MessagePort.prototype.postMessage = function (m, ...a) { if (m?.bend?.cents > 0) w.bent++; return post.call(this, m, ...a); };
  const conn = AudioNode.prototype.connect, seen = new WeakSet(), mods = new WeakMap();
  const tap = (node, key) => {
    const c = node.context, g = c.createGain(); conn.call(node, g);
    if (!mods.has(c)) mods.set(c, c.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))));
    mods.get(c).then(() => {
      const m = new AudioWorkletNode(c, 'meter'); w.rows[key] = [];
      m.port.onmessage = e => { w.rows[key].push(e.data.slice(0, 2)); if (w.keep && key === 'out') w.pcm.push(...e.data[2]); };
      conn.call(g, m); conn.call(m, c.destination);
    });
  };
  AudioNode.prototype.connect = function (d, ...a) {
    const r = conn.call(this, d, ...a);
    if (d instanceof AudioDestinationNode && !seen.has(d)) { seen.add(d); tap(this, 'out'); }
    if (this instanceof AudioWorkletNode && this.numberOfOutputs === 4 && !seen.has(this)) { seen.add(this); w.banks.push(this); const g = this.context.createGain(); for (let i = 0; i < 4; i++) conn.call(this, g, i); tap(g, 'bank' + (w.banks.length - 1)); }
    if (this instanceof AudioWorkletNode && this.numberOfInputs === 1 && this.numberOfOutputs === 1 && d instanceof GainNode && !seen.has(this)) { seen.add(this); tap(this, 'space'); }
    return r;
  };
};

const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const click = (pg, sel, text) => pg.evaluate(([sel, text]) => {
  const e = [...document.querySelectorAll(sel)].find(x => !text || x.textContent.trim().toLowerCase() === text.toLowerCase());
  if (!e) throw new Error(`no ${sel} ${text ?? ''}`); (e.closest('button') ?? e).click();
}, [sel, text]);
async function open(width, height) {
  const ctx = await b.newContext({ viewport: { width, height }, deviceScaleFactor: shots ? 2 : 1, hasTouch: width < 600 });
  await ctx.addInitScript(hook);
  const pg = await ctx.newPage(); pg.on('pageerror', e => fails.push(`${width} px: ${e.message}`)); pg.on('console', m => { if (m.type() === 'error' && m.text().includes('Rack')) fails.push(m.text()); });
  await pg.goto(url, { waitUntil: 'load' }); await pg.waitForTimeout(2000);
  await click(pg, 'button[title="Reset Optical Synth"]'); await pg.waitForTimeout(600);
  return pg;
}
const listen = async (pg, ms, keep = false) => {
  await pg.evaluate(k => { for (const r of Object.values(window.__w.rows)) r.length = 0; window.__w.pcm.length = 0; window.__w.keep = k; }, keep); await pg.waitForTimeout(ms);
  return pg.evaluate(() => Object.fromEntries(Object.entries(window.__w.rows).map(([k, r]) => [k, { lufs: -0.691 + 10 * Math.log10(r.reduce((a, x) => a + x[0], 0) / Math.max(1, r.length) + 1e-20), peak: Math.max(0, ...r.map(x => x[1])) }])));
};
const saveWav = async (pg, name) => {
  const { s, rate } = await pg.evaluate(() => { const p = window.__w.pcm, o = new Int16Array(p.length * 128); for (let k = 0; k < p.length; k++) for (let i = 0; i < 128; i++) o[((k >> 1) * 128 + i) * 2 + (k & 1)] = Math.max(-1, Math.min(1, p[k][i])) * 32767; const u = new Uint8Array(o.buffer); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return { s: btoa(s), rate: window.__w.banks[0]?.context.sampleRate ?? 48000 }; });
  const d = Buffer.from(s, 'base64'), h = Buffer.alloc(44);
  h.write('RIFF'); h.writeUInt32LE(36 + d.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(d.length, 40);
  fs.mkdirSync(wavs, { recursive: true }); fs.writeFileSync(path.join(wavs, `${name.replace(/ /g, '-')}.wav`), Buffer.concat([h, d]));
};

const heard = {}, DRONE_GAIN = 0.5; // the slider's default

// Each section's presets on two pages, the switching off and unplugging on the second.
const lines = await Promise.all(['drone', 'sequencer'].flatMap(kind => [0, 1].map(async half => {
  const pg = await open(1000, 800), say = [], toggle = kind === 'drone' ? 'Toggle Drone' : 'Toggle Sequencer';
  await click(pg, 'button[title="Toggle Drone"]'); // the first start builds the audio
  await pg.waitForFunction(() => window.__w.rows.out?.length > 10, null, { timeout: 15000 });
  if (kind === 'sequencer') await click(pg, 'button[title="Toggle Drone"]');
  await click(pg, `button[title="${kind === 'drone' ? 'Drone' : 'Sequencer'} Settings"]`);
  await pg.waitForTimeout(700);
  // A drone needs its slowest attack, up to 6 s; a sequence two bars. A Rack drone swells and sinks
  // by up to 6 dB, so 3 s of it say little: over 16 s it stays within about 2 dB of its mean.
  for (const name of [...PLAIN[kind], ...RACK[kind]].filter((_, i) => i % 2 === half)) { await click(pg, 'button span', name); await pg.waitForTimeout(kind === 'drone' ? 7000 : 3000); heard[name] = await listen(pg, wavs ? 14000 : kind === 'sequencer' ? 5500 : RACK.drone.includes(name) ? 16000 : 3000, !!wavs); if (wavs) await saveWav(pg, name); }
  if (!half) { await pg.context().close(); return []; }
  await click(pg, 'button span', PLAIN[kind][1]); await pg.waitForTimeout(8000);
  const back = await listen(pg, kind === 'drone' ? 3000 : 5500), heard0 = heard[PLAIN[kind][1]].out.lufs;
  say.push(` ${expect(Math.abs(back.out.lufs - heard0) < 2 && back.bank0.lufs < -90, `a plain ${kind} after the Rack: ${JSON.stringify(back)}`)} a plain one after them: ${back.out.lufs.toFixed(1)} LUFS (${heard0.toFixed(1)} before), the Rack at ${back.bank0.lufs.toFixed(0)}`);
  await click(pg, 'button span', RACK[kind][0]); await pg.waitForTimeout(3000);
  if (kind === 'drone') {
    await pg.evaluate(() => { const s = [...document.querySelectorAll('select')].find(x => [...x.options].some(o => o.value === 'spread')); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'spread'); window.__w.bent = 0; s.dispatchEvent(new Event('change', { bubbles: true })); });
    await pg.waitForTimeout(300); const bent = await pg.evaluate(() => window.__w.bent);
    say.push(` ${expect(bent > 0, 'the Spread LFO does not reach the Rack')} the Spread LFO reaches the Rack's pitch`);
  }
  await click(pg, `button[title="${toggle}"]`); await pg.waitForTimeout(14000);
  const off = await listen(pg, 1500);
  say.push(` ${expect(off.out.lufs < -60 && off.bank0.lufs < -80, `${kind} off: ${JSON.stringify(off)}`)} 14 s after it is turned off: ${off.out.lufs.toFixed(0)} LUFS, the Rack at ${off.bank0.lufs.toFixed(0)}`);
  await click(pg, `button[title="${toggle}"]`); await pg.waitForTimeout(3000);
  await pg.evaluate(() => window.__w.banks.forEach(x => x.disconnect())); await pg.waitForTimeout(12000);
  const without = await listen(pg, 2000);
  say.push(` ${expect(without.out.lufs < -60, `the ${kind}'s oscillators sound under the Rack: ${without.out.lufs.toFixed(0)} LUFS`)} with the Rack unplugged: ${without.out.lufs.toFixed(0)} LUFS`);
  await pg.context().close();
  return say;
})));
for (const kind of ['drone', 'sequencer']) {
  const plain = PLAIN[kind].map(n => heard[n].out.lufs), ref = plain.reduce((a, x) => a + x, 0) / plain.length;
  console.log(`${kind}: the plain presets are ${plain.map(x => x.toFixed(1)).join(', ')} LUFS`);
  for (const n of RACK[kind]) { const h = heard[n]; console.log(` ${expect(Math.abs(h.out.lufs - ref) <= 4 && h.out.peak < 0.95 && (kind !== 'drone' || h.space.peak / DRONE_GAIN <= 0.75) && h.bank0.lufs > -60, `${n}: ${h.out.lufs.toFixed(1)} LUFS against ${ref.toFixed(1)}, peak ${h.out.peak.toFixed(2)}`)} ${n.padEnd(16)} ${h.out.lufs.toFixed(1)} LUFS  peak ${h.out.peak.toFixed(2)}${kind === 'drone' ? `, ${(h.space.peak / DRONE_GAIN).toFixed(2)} on its bus with Drone Gain at 100 %` : ''}`); }
}
console.log(lines.flat().join('\n'));

await Promise.all([[390, 844], [1440, 900]].flatMap(size => ['drone', 'sequencer'].map(async kind => {
  const [width, height] = size;
  const pg = await open(width, height);
  await click(pg, `button[title="${kind === 'drone' ? 'Drone' : 'Sequencer'} Settings"]`); await pg.waitForTimeout(700);
  const panel = pg.getByTestId(`rack-${kind}`), waves = () => pg.evaluate(() => [...document.querySelectorAll('select')].filter(s => s.querySelector('optgroup[label=Rack]')).map(s => s.value));
  await panel.evaluate(p => [...p.querySelectorAll('button')].find(x => x.textContent === 'Bell').click()); await pg.waitForTimeout(300);
  await panel.evaluate(p => { const s = p.querySelector('[aria-label$="rack tone"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(s, '0.9'); s.dispatchEvent(new Event('input', { bubbles: true })); });
  await panel.evaluate(p => p.querySelector('[aria-label^="Add cable"]').click());
  await panel.scrollIntoViewIfNeeded(); await pg.waitForTimeout(400);
  const got = await waves(), box = await panel.evaluate(p => ({ cables: p.querySelectorAll('[role=group][aria-label*=" cable "]').length, tone: p.querySelector('[aria-label$="rack tone"]').value, over: p.scrollWidth - p.clientWidth, small: [...p.querySelectorAll('button,select')].filter(x => x.getBoundingClientRect().height < 43.5).length, right: p.getBoundingClientRect().right, cut: [...[...p.querySelectorAll('span,button')].filter(x => x.clientWidth > 0 && x.scrollWidth > x.clientWidth + 1).map(x => x.textContent), ...[...p.querySelectorAll('select')].filter(x => { const c = getComputedStyle(x), g = document.createElement('canvas').getContext('2d'); g.font = `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`; return g.measureText(x.selectedOptions[0].textContent.toUpperCase()).width + 20 > x.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight); }).map(x => x.selectedOptions[0].textContent)] }));
  if (shots) { fs.mkdirSync(shots, { recursive: true }); await pg.screenshot({ path: path.join(shots, `${kind}-${width}.png`) }); }
  console.log(` ${expect(got.length > 0 && got.every(w => w === 'bell') && box.tone === '0.9' && box.cables === 1 && box.over <= 0 && !box.small && box.right <= width && !box.cut.length, `${kind} panel at ${width} px: ${JSON.stringify({ got, ...box })}`)} the ${kind} panel at ${width} px: gives every voice a bell, nothing cut off or under 44 px`);
  await pg.context().close();
})));
await b.close(); srv.close();
if (fails.length) { console.error('\nFAILED\n' + fails.map(f => ' - ' + f).join('\n')); process.exit(1); }
console.log('\nall ok');
