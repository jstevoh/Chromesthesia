// How loud the Rack's drones get in the long run (roadmap 1.71). They change by themselves for
// ever, so a peak heard in a few seconds is chance: check:rack-sections-app, which hears 3 s of
// each in the live app, passed one and failed it the next time. Here the app's own drone.ts, its
// Rack and its room play each for MINUTES in an OfflineAudioContext, faster than they sound:
//   peak   on the drone's bus with Drone Gain at 100 %, never over 0.75 (as in check:drone)
//   LUFS   at the default volumes, as check:levels has it for the others: near DRONE_TARGET
// Five minutes find most of it. The trims in levels.ts were chosen on 30, which take five.
//   node scripts/rack-drones-peak-check.mjs [minutes] [part of a name]
import http from 'node:http';
import path from 'node:path';
import { chromium, esbuild, load, root } from './patch-app.mjs';

const MINUTES = Number(process.argv[2] ?? 5), only = process.argv[3]?.toLowerCase() ?? '', SR = 48000;
const PEAK = 0.75, NEAR = 5, MASTER = 0.5; // LU from the target: the others reach 6 under it; the master's default
const { RACK_DRONES } = load('rack/sections.ts'), { droneTrim, DRONE_TARGET } = load('audio/levels.ts'), { DRONE_DEFAULTS } = load('audio/droneDefaults.ts');
const drones = RACK_DRONES.filter(d => d.name.toLowerCase().includes(only));
if (!only && drones.length < 6) throw new Error('the Rack drones were not found');

// The room is a worklet, which needs an address of its own.
const worklet = { name: 'worklet', setup(b) {
  b.onResolve({ filter: /\?worker&url$/ }, () => ({ path: 'rack', namespace: 'worklet' }));
  b.onLoad({ filter: /.*/, namespace: 'worklet' }, () => ({ contents: 'export default "/rack.worklet.js";' }));
} };
const rackCode = esbuild.buildSync({ entryPoints: [path.join(root, 'src/rack/rack.worklet.ts')], bundle: true, write: false, format: 'iife', target: 'es2022' }).outputFiles[0].text;
const code = (await esbuild.build({
  stdin: { contents: `export { buildDrone } from './drone'; export { prepareRack } from '../rack/section';
    export { OfflineClock, setOfflineClock } from '../bounce/offlineClock'; export { renderOffline } from '../bounce/renderOffline';`, resolveDir: path.join(root, 'src/audio'), loader: 'ts' },
  plugins: [worklet], bundle: true, write: false, format: 'iife', globalName: 'M', target: 'es2022',
})).outputFiles[0].text;
const srv = http.createServer((q, r) => { const js = q.url.endsWith('.js'); r.writeHead(200, { 'content-type': js ? 'text/javascript' : 'text/html' }).end(js ? rackCode : '<!doctype html><title>check</title>'); });
await new Promise(done => srv.listen(0, done));

const b = await chromium.launch(), fails = [];
/** One drone from its start: the peak and the K-weighted power of every second. */
async function listen(d) {
  const pg = await b.newPage();
  pg.on('console', m => { if (m.type() === 'error') fails.push(`${d.name}: ${m.text()}`); });
  await pg.goto(`http://localhost:${srv.address().port}/`);
  await pg.addScriptTag({ content: code });
  const rows = await pg.evaluate(async ({ d, level, SR, seconds }) => {
    const M = window.M, ctx = new OfflineAudioContext(2, SR * seconds, SR), clock = new M.OfflineClock();
    await M.prepareRack(ctx, ['ladder']);
    M.setOfflineClock(clock); // each page has its own, for one render
    const through = ctx.createGain();
    const settings = { enabled: true, playing: true, voices: d.voices, level, cutoff: d.cutoff, resonance: d.resonance, spread: d.spread,
      lfoFreq: d.lfo.freq, lfoAmount: d.lfo.amount, lfoTarget: d.lfo.target, saturation: d.saturation, reverbSend: 0, subAmount: 0, rack: d.rack };
    M.buildDrone(ctx, { effects: { input: through, output: through }, to: ctx.destination, settings: { ...settings, playing: false } }).set(settings, 0);
    const buffer = await M.renderOffline({ ctx, signal: new AbortController().signal, onFrame: (t) => { clock.advance(t); clock.endFrame(); } });
    const out = Array.from({ length: seconds }, () => ({ peak: 0, power: 0 }));
    for (const x of [buffer.getChannelData(0), buffer.getChannelData(1)]) {
      let a1 = 0, a2 = 0, c1 = 0, c2 = 0; // BS.1770's two filters at 48 kHz
      for (let i = 0; i < x.length; i++) {
        const row = out[(i / SR) | 0], v = x[i], u = v + 1.69065929318241 * a1 - 0.73248077421585 * a2;
        const y = 1.53512485958697 * u - 2.69169618940638 * a1 + 1.19839281085285 * a2; a2 = a1; a1 = u;
        const w = y + 1.99004745483398 * c1 - 0.99007225036621 * c2, z = w - 2 * c1 + c2; c2 = c1; c1 = w;
        row.power += z * z / SR; row.peak = Math.max(row.peak, Math.abs(v));
      }
    }
    return out;
  }, { d, level: droneTrim(d.name), SR, seconds: Math.round(MINUTES * 60) });
  await pg.close();
  return rows;
}

const db = (x) => 20 * Math.log10(x), found = {}, left = [...drones], began = Date.now();
await Promise.all([0, 1, 2, 3].map(async () => { for (let d; (d = left.shift());) found[d.name] = await listen(d); }));
await b.close(); srv.close();
console.log(`${MINUTES} min of each, in ${((Date.now() - began) / 1000).toFixed(0)} s`);
for (const { name } of drones) {
  const rows = found[name], peaks = rows.map(r => r.peak), peak = Math.max(...peaks), at = peaks.indexOf(peak), body = rows.slice(10);
  const lufs = -0.691 + 10 * Math.log10(body.reduce((a, r) => a + r.power, 0) / body.length * (DRONE_DEFAULTS.volume * MASTER) ** 2);
  console.log(` ${name.padEnd(18)} peak ${peak.toFixed(3)} at ${at} s, ${lufs.toFixed(1)} LUFS, with ${db(droneTrim(name)).toFixed(1)} dB of at most ${db(droneTrim(name) * PEAK / peak).toFixed(1)}`);
  if (!(peak <= PEAK)) fails.push(`${name} peaks at ${peak.toFixed(2)} with Drone Gain at 100 %, over ${PEAK}`);
  if (!(Math.abs(lufs - DRONE_TARGET) <= NEAR)) fails.push(`${name} plays at ${lufs.toFixed(1)} LUFS, not near ${DRONE_TARGET}`);
}
if (fails.length) { console.error(`\nFAIL\n- ${fails.join('\n- ')}`); process.exit(1); }
console.log(`\nOK: no Rack drone goes over ${PEAK} in ${MINUTES} minutes`);
