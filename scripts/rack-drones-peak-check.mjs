// How loud the Rack's drones ever get (roadmap 1.71, 1.74). They change by themselves for ever, and
// a peak is mostly the room's doing: a note that drifts onto one of the reverb's own resonances and
// rests there swells to twice its level for 2 or 3 s, once in many minutes. When, depends on what
// played before. So listening for a while from one start is a throw of dice, however long the while.
//   --search   plays every drone for 20 minutes from each of many starts, after two other drones,
//              and prints the loudest moment of each: 8 hours a drone take an hour and a half
//   otherwise  plays those moments, below in LOUDEST, again: the same start, the same swell, every time
// The app's own drone.ts, its Rack and its room play in an OfflineAudioContext, faster than they sound:
//   peak   on the drone's bus with Drone Gain at 100 %, never over 0.75 (as in check:drone)
//   found  the moment is as loud as the search had it. If not, the sound has changed and the loudest
//          moment is another one: search again, and choose the trims in levels.ts by what it finds
//   LUFS   at the default volumes, as check:levels has it for the others: near DRONE_TARGET
//   node scripts/rack-drones-peak-check.mjs [part of a name]
//   node scripts/rack-drones-peak-check.mjs --search [starts, 24] [part of a name]
import http from 'node:http';
import path from 'node:path';
import { chromium, esbuild, load, root } from './patch-app.mjs';

/** The loudest moment --search found of each: what played before and for how long, the second it came at, and its peak with no trim. */
const LOUDEST = {
  'Slow Tide': { after: [['Wandering Voltage', 12], ['Bowed Cathedral', 33.1]], at: 674, peak: 0.354 },
  'Bowed Cathedral': { after: [['Slow Tide', 19.4], ['Warm Voltage', 22.9]], at: 1050, peak: 0.506 },
  'Warm Voltage': { after: [['Whole System', 35.4], ['Singing Bowls', 20.8]], at: 192, peak: 0.345 },
  'Singing Bowls': { after: [['Slow Tide', 3.5], ['Wandering Voltage', 21.7]], at: 1011, peak: 0.382 },
  'Whole System': { after: [['Slow Tide', 31.545953382469126], ['Warm Voltage', 11.321306643033182]], at: 225, peak: 0.406 },
  'Wandering Voltage': { after: [['Singing Bowls', 27.9], ['Warm Voltage', 26.4]], at: 266, peak: 0.476 },
};
const args = process.argv.slice(2), search = args[0] === '--search', STARTS = search && Number(args[1]) || 24;
const only = (args.filter(a => a !== '--search' && !Number(a))[0] ?? '').toLowerCase(), SR = 48000, SEARCH = 1200, ALIKE = 0.03;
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
/** The last of `steps`, [name, seconds], played after the others: the peak and the K-weighted power of its every second. */
async function listen(steps) {
  const pg = await b.newPage(), name = steps.at(-1)[0];
  pg.on('console', m => { if (m.type() === 'error') fails.push(`${name}: ${m.text()}`); });
  await pg.goto(`http://localhost:${srv.address().port}/`);
  await pg.addScriptTag({ content: code });
  const rows = await pg.evaluate(async ({ steps, SR }) => {
    const M = window.M, from = steps.slice(0, -1).reduce((a, s) => a + s.seconds, 0), seconds = steps.at(-1).seconds;
    const ctx = new OfflineAudioContext(2, Math.ceil(SR * (from + seconds)), SR), clock = new M.OfflineClock();
    await M.prepareRack(ctx, ['ladder']);
    M.setOfflineClock(clock); // each page has its own, for one render
    const through = ctx.createGain();
    const settings = ({ d, level }) => ({ enabled: true, playing: true, voices: d.voices, level, cutoff: d.cutoff, resonance: d.resonance, spread: d.spread,
      lfoFreq: d.lfo.freq, lfoAmount: d.lfo.amount, lfoTarget: d.lfo.target, saturation: d.saturation, reverbSend: 0, subAmount: 0, rack: d.rack });
    const drone = M.buildDrone(ctx, { effects: { input: through, output: through }, to: ctx.destination, settings: { ...settings(steps[0]), playing: false } });
    drone.set(settings(steps[0]), 0);
    let k = 1, next = steps[0].seconds;
    const buffer = await M.renderOffline({ ctx, signal: new AbortController().signal, onFrame: (t) => {
      clock.advance(t);
      if (k < steps.length && t >= next) { drone.set(settings(steps[k]), t); next += steps[k++].seconds; }
      clock.endFrame();
    } });
    const out = Array.from({ length: seconds }, () => ({ peak: 0, power: 0 })), first = Math.ceil(from * SR);
    for (const x of [buffer.getChannelData(0), buffer.getChannelData(1)]) {
      let a1 = 0, a2 = 0, c1 = 0, c2 = 0; // BS.1770's two filters at 48 kHz
      for (let i = first; i < x.length; i++) {
        const row = out[Math.min(seconds - 1, ((i - first) / SR) | 0)], v = x[i], u = v + 1.69065929318241 * a1 - 0.73248077421585 * a2;
        const y = 1.53512485958697 * u - 2.69169618940638 * a1 + 1.19839281085285 * a2; a2 = a1; a1 = u;
        const w = y + 1.99004745483398 * c1 - 0.99007225036621 * c2, z = w - 2 * c1 + c2; c2 = c1; c1 = w;
        row.power += z * z / SR; row.peak = Math.max(row.peak, Math.abs(v));
      }
    }
    return out;
  }, { steps: steps.map(([name, seconds]) => ({ d: RACK_DRONES.find(d => d.name === name), level: droneTrim(name), seconds })), SR });
  await pg.close();
  const peaks = rows.map(r => r.peak), peak = Math.max(...peaks), body = rows.slice(10);
  return { peak, at: peaks.indexOf(peak), lufs: -0.691 + 10 * Math.log10(body.reduce((a, r) => a + r.power, 0) / body.length * (DRONE_DEFAULTS.volume * MASTER) ** 2) };
}
const db = (x) => 20 * Math.log10(x), began = Date.now();
/** Four at a time, in the order given. */
async function all(jobs, play) {
  const left = [...jobs];
  await Promise.all([0, 1, 2, 3].map(async () => { for (let j; (j = left.shift());) await play(j); }));
  await b.close(); srv.close();
  console.log(`in ${((Date.now() - began) / 1000).toFixed(0)} s`);
}

if (search) {
  let seed = 1;
  const dice = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32, found = {};
  const start = (name) => { // two others before it, 3 to 40 s of each
    const others = RACK_DRONES.map(d => d.name).filter(n => n !== name), one = others.splice(dice() * others.length | 0, 1)[0];
    return [one, others[dice() * others.length | 0]].map(n => [n, Math.round(30 + 370 * dice()) / 10]);
  };
  await all(Array.from({ length: STARTS }, () => drones.map(d => ({ name: d.name, after: start(d.name) }))).flat(), async ({ name, after }) => {
    const heard = await listen([...after, [name, SEARCH]]);
    (found[name] ??= []).push({ after, at: heard.at, peak: heard.peak / droneTrim(name) });
  });
  for (const { name } of drones) {
    const [top] = found[name].sort((a, b) => b.peak - a.peak);
    console.log(` // ${found[name].length} starts, their peaks as it is trimmed: ${found[name].map(f => (f.peak * droneTrim(name)).toFixed(2)).join(' ')}; at most ${db(PEAK / top.peak).toFixed(1)} dB`);
    console.log(`  '${name}': ${JSON.stringify({ ...top, peak: +top.peak.toFixed(3) }).replace(/"(after|at|peak)":/g, ' $1: ').replace(/"/g, "'").replace(/}$/, ' }')},`);
  }
} else {
  const heard = {};
  await all(drones, async ({ name }) => { heard[name] = await listen([...LOUDEST[name].after, [name, Math.max(120, LOUDEST[name].at + 5)]]); });
  for (const { name } of drones) {
    const { peak, at, lufs } = heard[name], due = LOUDEST[name].peak * droneTrim(name);
    console.log(` ${name.padEnd(18)} peak ${peak.toFixed(3)} at ${at} s (the search: ${due.toFixed(3)} at ${LOUDEST[name].at} s), ${lufs.toFixed(1)} LUFS, with ${db(droneTrim(name)).toFixed(1)} dB of at most ${db(droneTrim(name) * PEAK / peak).toFixed(1)}`);
    if (!(peak <= PEAK)) fails.push(`${name} peaks at ${peak.toFixed(2)} with Drone Gain at 100 %, over ${PEAK}`);
    if (!(Math.abs(peak / due - 1) <= ALIKE)) fails.push(`${name}'s loudest moment isn't where the search found it: the sound has changed, so search again (top of this script)`);
    if (!(Math.abs(lufs - DRONE_TARGET) <= NEAR)) fails.push(`${name} plays at ${lufs.toFixed(1)} LUFS, not near ${DRONE_TARGET}`);
  }
}
if (fails.length) { console.error(`\nFAIL\n- ${fails.join('\n- ')}`); process.exit(1); }
if (!search) console.log(`\nOK: no Rack drone goes over ${PEAK} at its loudest`);
