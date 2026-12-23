// In-app check for roadmap 1.65: switching Optical Synth off while it plays has to let its notes
// go. The scan loop stands still then, so whatever gates it had open used to stay open. Serves a
// built dist/ in headless Chromium, meters what the app sends to the speakers, and on a 1440 px
// desktop and a 390 px phone, for a patch of oscillators, one of the Rack's and one on steps:
//   on      the scanner alone, sounding
//   off     7 s after the switch, when the echoes and the reverb have rung out: silence
//   again   sounding once it is switched back on
// The meter leaves out what stands still: with nothing playing, Drive into Squash puts out a
// constant 0.002 (-54 dB) that no speaker turns into sound.
//   node scripts/synth-switch-check.mjs [distDir]
import path from 'node:path';
import { chromium, choosePatch, click, screens, serve } from './patch-app.mjs';

const dir = path.resolve(process.argv[2] ?? 'dist'), { srv, url } = await serve(dir), fails = [];
const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const seeded = () => { let seed = 7919; Math.random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296; };
const hook = () => {
  const m = window.__meter = { ss: 0, n: 0 }, conn = AudioNode.prototype.connect, taps = new WeakMap();
  const tapFor = (ctx) => {
    if (taps.has(ctx)) return taps.get(ctx);
    const t = ctx.createScriptProcessor(4096, 2, 2), mute = ctx.createGain();
    t.onaudioprocess = (e) => { for (let c = 0; c < 2; c++) {
      const x = e.inputBuffer.getChannelData(c), mean = x.reduce((a, v) => a + v, 0) / x.length;
      for (const v of x) m.ss += (v - mean) ** 2;
      m.n += x.length;
    } };
    mute.gain.value = 0; conn.call(t, mute); conn.call(mute, ctx.destination);
    taps.set(ctx, t); return t;
  };
  AudioNode.prototype.connect = function (dst, ...rest) {
    const r = conn.call(this, dst, ...rest);
    if (dst instanceof AudioDestinationNode && !(this instanceof GainNode && this.gain.value === 0)) conn.call(this, tapFor(dst.context));
    return r;
  };
};
const listen = async (pg) => {
  await pg.evaluate(() => { window.__meter.ss = window.__meter.n = 0; }); await pg.waitForTimeout(2500);
  return pg.evaluate(() => 10 * Math.log10(window.__meter.ss / Math.max(1, window.__meter.n) + 1e-20));
};
const toggle = (pg) => pg.evaluate(() => { const s = document.querySelector('[role=switch][aria-label="Optical synth"]'); s.click(); });
const isOn = (pg) => pg.evaluate(() => document.querySelector('[role=switch][aria-label="Optical synth"]').ariaChecked === 'true');

async function run(device, patch) {
  const id = `${device}, ${patch}`, ctx = await b.newContext(screens[device]);
  try {
    await ctx.addInitScript(seeded); await ctx.addInitScript(hook);
    const pg = await ctx.newPage();
    pg.on('pageerror', e => fails.push(`${id}: page error, ${e.message}`));
    await pg.goto(url, { waitUntil: 'load' }); await pg.waitForTimeout(1500);
    // The first tap plays First Light; the patch then takes over, without the drone and the sequencer.
    await pg.mouse.click(screens[device].viewport.width / 2, screens[device].viewport.height / 2); await pg.waitForTimeout(1000);
    await click(pg, 'Optical Settings'); await pg.waitForTimeout(700);
    await choosePatch(pg, patch); await pg.waitForTimeout(3000);
    const on = await listen(pg), was = await isOn(pg);
    await toggle(pg); await pg.waitForTimeout(7000);
    const off = await listen(pg), then = await isOn(pg);
    await toggle(pg); await pg.waitForTimeout(1500);
    const again = await listen(pg);
    console.log(`${id.padEnd(28)} on ${on.toFixed(1).padStart(7)}  off ${off.toFixed(1).padStart(7)}  again ${again.toFixed(1).padStart(7)} dB`);
    if (!was || then) fails.push(`${id}: the switch didn't move (the check is broken)`);
    if (!(on > -45)) fails.push(`${id}: silent before the switch (the check is broken), ${on.toFixed(1)} dB`);
    if (!(off < -60)) fails.push(`${id}: ${off.toFixed(1)} dB seven seconds after Optical Synth is switched off`);
    if (!(again > -45)) fails.push(`${id}: silent when switched back on, ${again.toFixed(1)} dB`);
  } catch (e) { fails.push(`${id}: ${e.message.split('\n')[0]}`); }
  await ctx.close();
}
// Two at a time: more at once and the meter drops sound.
const todo = ['desktop', 'phone'].flatMap(d => ['Deep Sea Echo', 'Glass Strings', 'Solar Flare'].map(p => [d, p]));
await Promise.all([0, 1].map(async () => { while (todo.length) await run(...todo.shift()); }));
await b.close(); srv.close();
if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
