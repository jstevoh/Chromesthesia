// In-app check for roadmap 1.56 to 1.60, 1.64 and 1.66, small bugs the other checks came across. Serves a
// built dist/ to headless Chromium, on a 1440 px desktop and by touch on a 390 px phone:
//   reset    - after a drone patch with an effect on it, Reset brings back the plain drone (its
//              four sines and nothing else), and leaves the scanner's sliders where the panel's
//              own "Reset Optical Synth to Defaults" puts them
//   recorder - the record button's own setting records sound; "Video" says that it has none
//   crash    - a recording in progress when the app crashes is saved, up to the crash
//   video    - an uploaded video waits, showing its first frame, until Play
//   picture  - a picture uploaded while playing is heard at once; while stopped it waits
//   path     - the Scanning Presets menu names the path only when it is the one playing
//   bars     - on a phone the app's name is clear of the Stop button, recording or not, and the
//              video loop bar's words are on one line each
//   first    - the first note after the audio starts is on pitch, and as loud as the next ones
//   still    - nothing turns behind a picture, or at all when the system asks for less motion
// The same script runs on a build of main for the "before" numbers.
//   node scripts/small-bugs-check.mjs [distDir] [--only part] [--shots dir]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { switchDrone } from './drone-switch.mjs';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const option = (name) => { const at = args.indexOf(name); return at >= 0 ? args.splice(at, 2)[1] : null; };
const only = option('--only'), shots = option('--shots');
const dir = path.resolve(args[0] || 'dist');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png' };
const srv = http.createServer((q, s) => {
  let p = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { if (path.extname(p)) { s.writeHead(404); return s.end(); } p = path.join(dir, 'index.html'); }
  s.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(s);
}).listen(0);
const url = `http://localhost:${srv.address().port}/`;
const clip = fileURLToPath(new URL('./fixtures/tone-1000.webm', import.meta.url));

// Page hook. Taps what reaches the speakers, and each scanner voice on its way into its panner
// (the first sixteen made), where voices that share a pitch can't cancel. Once __break is set,
// every percentage the app renders throws. Math.random is seeded: each run opens the same.
const hook = () => {
  let seed = 7919;
  Math.random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const conn = AudioNode.prototype.connect, code = `registerProcessor('power', class extends AudioWorkletProcessor {
    process([x]) {
      let sum = 0;
      for (const c of x) for (const v of c) sum += v * v;
      this.port.postMessage([sum / 128, x[0] ? x[0].slice() : new Float32Array(128)]);
      return true;
    }
  })`;
  window.__notes = []; window.__voicesReady = false;
  let voices = 0, merger = null, heard = null;
  AudioNode.prototype.connect = function (dst, ...rest) {
    const r = conn.call(this, dst, ...rest);
    if (dst instanceof AudioDestinationNode && !(this instanceof AudioWorkletNode)) {
      if (!heard) { heard = window.__heard = dst.context.createAnalyser(); heard.fftSize = 32768; heard.smoothingTimeConstant = 0; }
      conn.call(this, heard);
    }
    if (dst instanceof StereoPannerNode && voices < 16) {
      if (!merger) {
        merger = this.context.createChannelMerger(16);
        const ctx = this.context;
        ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))).then(() => {
          const n = new AudioWorkletNode(ctx, 'power', { numberOfOutputs: 1 });
          n.port.onmessage = (e) => window.__notes.push(e.data);
          conn.call(merger, n); conn.call(n, ctx.destination);
          window.__voicesReady = true;
        });
      }
      conn.call(this, merger, 0, voices++);
    }
    return r;
  };
  const fixed = Number.prototype.toFixed;
  Number.prototype.toFixed = function (d) { if (window.__break && d === 0) throw new TypeError('small-bugs-check broke this render'); return fixed.call(this, d); };
};

const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const screens = {
  desktop: { viewport: { width: 1440, height: 900 } },
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
};
const fails = [], ok = (pass, what) => { if (!pass) fails.push(what); };
const say = (part, name, text) => console.log(`${part.padEnd(9)}${name.padEnd(9)}${text}`);

async function open(name, more = {}) {
  const o = { ...screens[name], ...more };
  const ctx = await b.newContext({ ...o, acceptDownloads: true, ...(shots ? { deviceScaleFactor: 2 } : {}) });
  await ctx.addInitScript(hook);
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => { if (!e.message.includes('small-bugs-check')) fails.push(`${name}: page error, ${e.message}`); });
  await pg.goto(url, { waitUntil: 'load' }); await pg.waitForTimeout(2000);
  // Real input at a button's centre: the header's buttons animate, so Playwright's wait for a
  // stable element never ends.
  const press = async (loc) => {
    await loc.evaluate((e) => e.scrollIntoView({ block: 'center', inline: 'center' }));
    await pg.waitForTimeout(150);
    const r = await loc.boundingBox(), at = [r.x + r.width / 2, r.y + r.height / 2];
    await (o.hasTouch ? pg.touchscreen.tap(...at) : pg.mouse.click(...at));
  };
  const title = (t) => pg.locator(`button[title="${t}"]`).first();
  const panel = async (t) => { await title(t).evaluate((e) => e.click()); await pg.waitForTimeout(700); };
  const upload = async (file) => { await panel('Optical Settings'); await pg.setInputFiles('#image-input-settings', file); await pg.waitForTimeout(900); await panel('Optical Settings'); };
  return { ctx, pg, press, title, panel, upload };
}
const db = (x) => 10 * Math.log10(x + 1e-20);

const parts = {
  async reset(name) {
    const { ctx, pg, press, title, panel } = await open(name);
    const sliders = () => pg.evaluate(() => [...document.querySelectorAll('.menu-panel input[type=range]')].map((e) => Number(e.value)));
    // The first visit has a drone patch waiting; give the drone an effect as well.
    await panel('Drone Settings');
    const fuzz = await pg.evaluate(() => { const e = [...document.querySelectorAll('.menu-panel button')].filter((e) => /^fuzz/i.test(e.textContent.trim())); e[0]?.click(); return e.length; });
    ok(fuzz, `reset ${name}: no Fuzz button on the drone (the check is broken)`);
    // On desktop, a drone of Rack voices with dials of its own (roadmap 1.52) in place of the patch.
    const dials = () => pg.evaluate(() => [...document.querySelectorAll('[data-testid="rack-drone"] input[type=range]')].map((e) => Number(e.value)).join(' '));
    const rackButton = async (text) => { await pg.evaluate((text) => [...document.querySelectorAll('[data-testid="rack-drone"] button')].find((e) => e.textContent.trim() === text).click(), text); await pg.waitForTimeout(300); };
    let plain, tide;
    if (name === 'desktop') {
      const waves = await pg.evaluate(() => [...document.querySelectorAll('[data-testid="rack-drone"] button')].map((e) => e.getAttribute('aria-pressed')));
      ok(waves[0] === 'true', `reset ${name}: the drone starts on Rack voices (the check is broken)`);
      await rackButton('Bell'); plain = await dials();
      await pg.evaluate(() => [...document.querySelectorAll('button span')].find((e) => e.textContent.trim() === 'Slow Tide').closest('button').click());
      await pg.waitForTimeout(400); tide = await dials();
      ok(plain && tide && plain !== tide, `reset ${name}: Slow Tide did not move the Rack's dials (the check is broken)`);
    }
    await panel('Drone Settings');
    const steps = (to) => pg.evaluate((to) => {
      const e = [...document.querySelectorAll('section')].filter((s) => [...s.querySelectorAll('label')].some((l) => l.textContent.trim() === 'Step Sequencer')).flatMap((s) => [...s.querySelectorAll('button')]).find((e) => /^(Enabled|Disabled)$/.test(e.textContent.trim()));
      if (to && e.textContent.trim() !== to) e.click();
      return e.textContent.trim();
    }, to);
    await panel('Optical Settings'); await steps('Enabled'); await pg.waitForTimeout(200);
    ok(await steps() === 'Enabled', `reset ${name}: the Step Sequencer did not switch on (the check is broken)`);
    await panel('Optical Settings');
    await press(title('Reset Optical Synth')); await pg.waitForTimeout(500);

    await switchDrone(pg, screens[name].hasTouch); await pg.waitForTimeout(3500);
    const tone = await pg.evaluate(() => {
      const n = window.__heard, x = new Float32Array(n.frequencyBinCount); n.getFloatFrequencyData(x);
      const hz = n.context.sampleRate / n.fftSize, near = [55, 110, 165, 220].map((f) => [f / 1.03 - 4, f * 1.03 + 4]);
      const sines = near.map(() => 0); let rest = 0;
      for (let i = Math.ceil(20 / hz); i < x.length; i++) { const p = 10 ** (x[i] / 10), at = near.findIndex(([lo, hi]) => i * hz >= lo && i * hz <= hi); if (at < 0) rest += p; else sines[at] += p; }
      return { sines, rest };
    });
    const all = tone.sines.reduce((a, v) => a + v, 0), even = Math.max(...tone.sines) / Math.min(...tone.sines);
    ok(db(all) > -70, `reset ${name}: the drone is silent (the check is broken)`);
    ok(db(tone.rest / all) < -30, `reset ${name}: the drone after Reset is not four sines, ${db(tone.rest / all).toFixed(1)} dB of something else`);
    ok(db(even) < 3, `reset ${name}: the drone's four sines are ${db(even).toFixed(1)} dB apart after Reset`);
    await switchDrone(pg, screens[name].hasTouch); await pg.waitForTimeout(300);
    if (plain) {
      await panel('Drone Settings'); await rackButton('Bell');
      const now = await dials();
      ok(now === plain, `reset ${name}: the drone's Rack dials are ${now} after Reset, not ${plain}`);
      await panel('Drone Settings');
    }

    await pg.locator('[role=dialog][aria-label="Drone unit"]').waitFor({ state: 'detached' }); // its sliders count too, until it has slid away
    await panel('Optical Settings');
    ok(await steps() === 'Disabled', `reset ${name}: the Step Sequencer is still on after Reset`);
    const after = await sliders(), n = after.length;
    await pg.evaluate(() => [...document.querySelectorAll('button')].find((e) => e.textContent.trim() === 'Reset Optical Synth to Defaults').click());
    await pg.waitForTimeout(500);
    const defaults = await sliders();
    const left = after.length === defaults.length ? after.filter((v, i) => v !== defaults[i]).length : `${Math.abs(after.length - defaults.length)} or more`;
    ok(n > 10, `reset ${name}: only ${n} sliders found (the check is broken)`);
    ok(left === 0, `reset ${name}: ${left} of the scanner's sliders are not at their defaults after Reset`);
    say('reset', name, `drone: ${db(tone.rest / all).toFixed(1)} dB beside its four sines, which are ${db(even).toFixed(1)} dB apart; scanner sliders left over: ${left}`);
    await ctx.close();
  },

  async recorder(name) {
    const { ctx, pg, press, title, panel } = await open(name);
    await press(title('Play')); await pg.waitForTimeout(500);
    await press(title('Start Recording')); await pg.waitForTimeout(3000);
    const got = pg.waitForEvent('download', { timeout: 15000 });
    await press(title('Stop Recording'));
    const file = await got, sound = await decode(pg, fs.readFileSync(await file.path()));
    ok(sound.db > -60, `recorder ${name}: the record button saves a file with no sound (${file.suggestedFilename().split('.').pop()})`);
    await panel('Recording Settings');
    const text = async (mode) => {
      await press(pg.locator('.menu-panel button').filter({ hasText: new RegExp(`^${mode}$`) }).first()); await pg.waitForTimeout(300);
      if (shots) await pg.screenshot({ path: path.join(shots, `recorder-${mode}-${name}.png`) });
      return pg.evaluate(() => /no sound/i.test(document.querySelector('.menu-panel').innerText));
    };
    const says = { Audio: await text('Audio'), Video: await text('Video'), Both: await text('Both') };
    ok(says.Video && !says.Audio && !says.Both, `recorder ${name}: "no sound" is said for ${Object.keys(says).filter((k) => says[k]).join(', ') || 'no mode'}, not just Video`);
    say('recorder', name, `the record button's file: sound ${sound.db > -60 ? `${sound.db.toFixed(1)} dB` : 'none'}; "Video" says it has none: ${says.Video}`);
    await ctx.close();
  },

  async crash(name) {
    const { ctx, pg, press, title, panel } = await open(name);
    const mode = name === 'desktop' ? 'Audio' : 'Both';
    await press(title('Play')); await pg.waitForTimeout(500);
    await panel('Recording Settings');
    await press(pg.locator('.menu-panel button').filter({ hasText: new RegExp(`^${mode}$`) }).first());
    await press(pg.locator('.menu-panel button').filter({ hasText: /^Start Recording$/ }));
    await title('Stop Recording').waitFor({ state: 'attached', timeout: 10000 });
    const began = Date.now(); await pg.waitForTimeout(4000);
    const got = pg.waitForEvent('download', { timeout: 5000 }).catch(() => null);
    const asked = (Date.now() - began) / 1000;
    await pg.evaluate(() => { window.__break = true; [...document.querySelectorAll('button')].find((e) => /mixer/i.test(e.title + e.textContent)).click(); });
    const file = await got; await pg.waitForTimeout(500);
    ok(await pg.locator('[data-testid="crash-screen"]').count(), `crash ${name}: the app did not crash (the check is broken)`);
    const sound = file && await decode(pg, fs.readFileSync(await file.path()));
    ok(sound, `crash ${name}: the recording is lost`);
    if (sound) {
      ok(sound.db > -60 && Math.abs(sound.seconds - asked) < 1.2, `crash ${name}: ${sound.seconds.toFixed(1)} s at ${sound.db.toFixed(1)} dB saved of ${asked.toFixed(1)} s`);
      // Tapped, not fetched: the live site's policy refuses fetch() on a blob: address.
      const link = pg.locator('[data-testid="crash-screen"] a[download]'), more = pg.waitForEvent('download', { timeout: 5000 }).catch(() => null);
      const again = await link.evaluate((a) => {
        const r = a.getBoundingClientRect(); a.click();
        return { name: a.download, tall: r.height, on: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight };
      }, null, { timeout: 5000 }).catch(() => null);
      const twice = again && await more;
      if (twice) again.bytes = fs.statSync(await twice.path()).size;
      ok(again && again.bytes === fs.statSync(await file.path()).size && again.tall >= 44 && again.on && /\.\w+$/.test(again.name), `crash ${name}: the message doesn't offer the recording again: ${JSON.stringify(again)}`);
    }
    if (shots) await pg.screenshot({ path: path.join(shots, `crash-${name}.png`) });
    say('crash', name, `${mode}, ${asked.toFixed(1)} s recorded; saved: ${sound ? `${sound.seconds.toFixed(1)} s at ${sound.db.toFixed(1)} dB` : 'nothing'}`);
    await ctx.close();
  },

  async video(name) {
    const { ctx, pg, press, title, upload } = await open(name);
    await upload(clip);
    const at = () => pg.evaluate(() => { const v = document.querySelector('video'); return { t: v.currentTime, paused: v.paused, frame: v.readyState >= 2 && v.videoWidth > 0 }; });
    const first = await at(); await pg.waitForTimeout(700); const later = await at();
    ok(later.paused && later.t === first.t && later.t < 0.1, `video ${name}: an uploaded video plays before Play (at ${later.t.toFixed(2)} s, paused ${later.paused})`);
    ok(later.frame, `video ${name}: no first frame while it waits`);
    await press(title('Play')); await pg.waitForTimeout(1200);
    const playing = await at();
    await press(title('Stop')); await pg.waitForTimeout(400);
    const stopped = await at();
    ok(!playing.paused && playing.t !== later.t, `video ${name}: Play does not start the video`);
    ok(stopped.paused, `video ${name}: Stop does not stop the video`);
    say('video', name, `before Play: ${later.paused ? 'waiting' : 'moving'} at ${later.t.toFixed(2)} s, a frame to see ${later.frame}; Play moves it ${!playing.paused}, Stop holds it ${stopped.paused}`);
    await ctx.close();
  },

  async picture(name) {
    const { ctx, pg, press, title, upload } = await open(name);
    const grey = await pg.evaluate(() => {
      const c = document.createElement('canvas'); c.width = 320; c.height = 180;
      const x = c.getContext('2d'); x.fillStyle = 'rgb(200,160,90)'; x.fillRect(0, 0, 320, 180);
      return c.toDataURL('image/png').split(',')[1];
    });
    const file = { name: 'flat.png', mimeType: 'image/png', buffer: Buffer.from(grey, 'base64') };
    const level = () => pg.evaluate(() => {
      const x = new Float32Array(32768); window.__heard?.getFloatTimeDomainData(x);
      return 10 * Math.log10(x.reduce((a, v) => a + v * v, 0) / x.length + 1e-20);
    });
    await upload(file); await pg.waitForTimeout(1200);
    const waits = await level();
    await press(title('Play')); await pg.waitForTimeout(1500);
    const before = await level();
    await upload(file); await pg.waitForTimeout(2000);
    const after = await level(), on = await title('Stop').count();
    ok(waits < -80, `picture ${name}: a picture uploaded while stopped sounds (${waits.toFixed(1)} dB)`);
    ok(before > -60, `picture ${name}: nothing sounds before the upload (the check is broken)`);
    ok(on && after > -60, `picture ${name}: a picture uploaded while playing is silent (${after.toFixed(1)} dB)`);
    say('picture', name, `uploaded while stopped ${waits.toFixed(1)} dB; playing ${before.toFixed(1)} dB, then ${after.toFixed(1)} dB after the next upload`);
    await ctx.close();
  },

  async path(name) {
    const { ctx, pg, panel } = await open(name);
    await panel('Optical Settings');
    const menu = pg.locator('select[aria-label="Scanning preset"]');
    const shown = () => menu.evaluate((e) => e.selectedOptions[0]?.text);
    const patch = await shown();
    await menu.selectOption({ label: 'Horizontal Scan' }); await pg.waitForTimeout(300);
    const picked = await shown();
    ok(patch === 'Custom path', `path ${name}: a patch with a path of its own is shown as "${patch}"`);
    ok(picked === 'Horizontal Scan', `path ${name}: Horizontal Scan is shown as "${picked}"`);
    say('path', name, `the opening patch's path: "${patch}"; after picking Horizontal Scan: "${picked}"`);
    await ctx.close();
  },

  async bars(name) {
    if (name !== 'phone') return;
    const { ctx, pg, press, title, upload } = await open(name);
    const text = `(e) => { const g = document.createRange(); g.selectNodeContents(e); return [...g.getClientRects()].filter((r) => r.width); }`;
    const gaps = [];
    const room = async (when) => {
      for (const width of [320, 375, 390, 393, 402, 412, 430]) {
        await pg.setViewportSize({ width, height: 844 }); await pg.waitForTimeout(150);
        const gap = await pg.evaluate((text) => {
          const name = eval(text)(document.querySelector('header h1')), stop = document.querySelector('header button[title="Stop"]').getBoundingClientRect();
          return name.length ? Math.round((stop.left - Math.max(...name.map((r) => r.right))) * 10) / 10 : null;
        }, text);
        gaps.push(gap);
        ok(gap === null || gap >= 4, `bars ${name}: at ${width} px${when} the app's name is ${gap} px from the Stop button`);
      }
      await pg.setViewportSize(screens[name].viewport);
    };
    await upload(clip);
    await press(title('Play')); await pg.waitForTimeout(500);
    await room('');
    const lines = await pg.evaluate((text) => [...document.querySelector('.loop-bar').querySelectorAll('.uppercase > div > *')].map((e) => new Set(eval(text)(e).map((r) => Math.round(r.top))).size), text);
    ok(lines.length === 3 && lines.every((n) => n === 1), `bars ${name}: the loop bar's words take ${lines.join(', ')} lines`);
    await press(title('Start Recording')); await title('Stop Recording').waitFor({ state: 'attached', timeout: 10000 }); await pg.waitForTimeout(1200);
    await room(', recording,');
    say('bars', name, `name to Stop: ${gaps.map((g) => g === null ? 'no name' : `${g} px`).join(', ')}; the loop bar's words take ${lines.join(', ')} lines`);
    await ctx.close();
  },

  async first(name) {
    const { ctx, pg, press, title, panel, upload } = await open(name);
    await press(title('Reset Optical Synth')); await pg.waitForTimeout(400);
    const flat = await pg.evaluate(() => {
      const c = document.createElement('canvas'); c.width = 320; c.height = 180;
      const x = c.getContext('2d'); x.fillStyle = 'rgb(90,190,255)'; x.fillRect(0, 0, 320, 180);
      return c.toDataURL('image/png').split(',')[1];
    });
    await upload({ name: 'flat.png', mimeType: 'image/png', buffer: Buffer.from(flat, 'base64') });
    // Height is the note after Reset, and its points move up and down: a level sweep holds each pitch.
    await panel('Optical Settings');
    await pg.locator('select:has(option:text-is("Horizontal Scan"))').selectOption({ label: 'Horizontal Scan' });
    await panel('Optical Settings');
    await pg.waitForFunction(() => window.__voicesReady, null, { timeout: 5000 });
    // The voices' power, summed, every 5 ms from the note's start, and the pitch of the first
    // voice 40 to 100 ms in against where it settles, in cents.
    const note = async () => {
      await pg.evaluate(() => { window.__notes = []; });
      await press(title('Play'));
      // 1.6 s of the note, however late a busy machine starts it.
      await pg.waitForFunction(() => {
        const x = window.__notes, from = x.findIndex(([p]) => p > 1e-7);
        return from >= 0 && x.length - from > 1.6 * window.__heard.context.sampleRate / 128;
      }, null, { timeout: 8000, polling: 100 }).catch(() => {});
      const r = await pg.evaluate(() => {
        const x = window.__notes, rate = window.__heard.context.sampleRate, from = x.findIndex(([p]) => p > 1e-7);
        if (from < 0) return { power: [], cents: 0 };
        const power = [], step = Math.round(0.005 * rate / 128);
        for (let i = from; i + step <= x.length && i < from + 1.3 * rate / 128; i += step) power.push(x.slice(i, i + step).reduce((a, [p]) => a + p, 0) / step);
        const wave = x.slice(from).flatMap(([, w]) => [...w]);
        const hz = (a, b) => {
          const up = [];
          for (let i = Math.round(a * rate); i < b * rate; i++) if (wave[i - 1] < 0 && wave[i] >= 0) up.push(i - wave[i] / (wave[i] - wave[i - 1]));
          return (up.length - 1) * rate / (up.at(-1) - up[0]);
        };
        return { power, cents: 1200 * Math.log2(hz(0.04, 0.1) / hz(1, 1.5)) };
      });
      await press(title('Stop')); await pg.waitForTimeout(1800);
      return r;
    };
    const notes = [await note(), await note(), await note()];
    ok(notes.every((n) => n.power.length > 200), `first ${name}: a note is missing (the check is broken)`);
    // The furthest two notes are apart in any 50 ms after the first 50. A note's start is known to
    // 5 ms, which matters while it rises, so the two are laid over each other where they fit best.
    const worst = ({ power: a }, { power: b }) => Math.min(...[-3, -2, -1, 0, 1, 2, 3].map((shift) => {
      const level = (x, from) => db(x.slice(from, from + 10).reduce((sum, v) => sum + v, 0) / 10);
      let most = 0;
      for (let i = 10; i + 13 < Math.min(a.length, b.length); i += 10) most = Math.max(most, Math.abs(level(a, i + shift) - level(b, i)));
      return most;
    }));
    const gap = worst(notes[0], notes[1]), usual = worst(notes[2], notes[1]), cents = notes.map((n) => n.cents);
    ok(gap < 1, `first ${name}: the first note is up to ${gap.toFixed(1)} dB from the second; the third is ${usual.toFixed(1)}`);
    ok(Math.abs(cents[0]) < 20, `first ${name}: the first note starts ${cents[0].toFixed(0)} cents off its pitch`);
    say('first', name, `the first note is up to ${gap.toFixed(2)} dB from the second, the third up to ${usual.toFixed(2)}; they start ${cents.map((c) => c.toFixed(0)).join(', ')} cents off pitch`);
    await ctx.close();
  },

  async still(name) {
    const { ctx, pg, press, title } = await open(name);
    // Whatever changes how the backdrop or the page's middle is drawn, by CSS or by script.
    // By the page's own clock, which stands while no frame is drawn. A busy machine drew 2 in 2.5 s once,
    // and an animation begins only when it has been drawn: nothing had moved yet, and nothing could have.
    const moving = (pg) => pg.evaluate(async () => {
      const look = () => [...document.querySelectorAll('.bg-psychedelic, main')].map((e) => { const s = getComputedStyle(e); return [s.transform, s.filter, s.backgroundPosition, s.scale].join(); });
      const frame = () => new Promise((r) => requestAnimationFrame(r)), late = performance.now() + 30000;
      const until = async (so) => { while (!so()) { if (performance.now() > late) throw new Error('the page drew too few frames in 30 s to see what moves'); await frame(); } };
      const layers = () => document.getAnimations().filter((e) => e.effect.target.matches('.bg-psychedelic, main'));
      await frame(); await until(() => !layers().some((e) => e.pending));
      const a = look(), from = document.timeline.currentTime; await until(() => document.timeline.currentTime >= from + 2500); const b = look();
      return `${a.filter((v, i) => v !== b[i]).length} of ${a.length}`;
    });
    // The backdrop turns once the picture is gone, so a Reset that leaves the picture is a fault of its own.
    const reset = async (pg, press, title) => {
      await press(title('Reset Optical Synth'));
      await pg.waitForSelector('[data-still]', { state: 'detached', timeout: 10000 }).catch(() => { throw new Error('the picture is still there 10 s after Reset'); });
    };
    const picture = await moving(pg);
    await reset(pg, press, title);
    const empty = await moving(pg);
    await ctx.close();
    const calm = await open(name, { reducedMotion: 'reduce' });
    await reset(calm.pg, calm.press, calm.title);
    const less = await moving(calm.pg);
    await calm.ctx.close();
    ok(picture.startsWith('0 '), `still ${name}: ${picture} layers move behind a picture`);
    ok(!empty.startsWith('0 '), `still ${name}: the empty page's backdrop doesn't move`);
    ok(less.startsWith('0 '), `still ${name}: ${less} layers move for someone who asked for less motion`);
    say('still', name, `moving: ${picture} layers behind a picture, ${empty} with none, ${less} with less motion asked for`);
  },
};

/** A recording's length and level, read back by the browser. */
async function decode(pg, bytes) {
  return pg.evaluate(async (b64) => {
    const raw = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    try {
      const a = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(raw.buffer);
      let ss = 0; for (let c = 0; c < a.numberOfChannels; c++) for (const v of a.getChannelData(c)) ss += v * v;
      return { seconds: a.duration, db: 10 * Math.log10(ss / (a.length * a.numberOfChannels) + 1e-20) };
    } catch { return { seconds: 0, db: -200 }; } // no sound in the file
  }, bytes.toString('base64'));
}

// Three pages at a time: more, and the audio thread runs late on a small machine.
const jobs = Object.entries(parts).filter(([k]) => !only || k === only).flatMap(([k, run]) => Object.keys(screens).map((name) => async () => {
  try { await run(name); } catch (e) { fails.push(`${k} ${name}: ${e.message.split('\n')[0]}`); }
}));
await Promise.all([1, 2, 3].map(async () => { while (jobs.length) await jobs.shift()(); }));
await b.close(); srv.close();
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
