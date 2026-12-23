// Films the demo videos (roadmap 1.41) from the scenes in src/demos/films.ts, a frame at a
// time, into src/demos/clips: one for a wide screen and one for an upright one. H.264 with
// no sound, because every iPhone plays it. Run from the repo root after changing a scene:
//   node scripts/demo-films.mjs [lanterns koi lava]
// Needs ffmpeg with libx264, and the cloud sessions' Playwright.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import { build } from 'esbuild';
const { chromium } = createRequire(import.meta.url)('playwright');

const FPS = 24, SHAPES = { wide: [960, 540], tall: [540, 960] };
// Quality per scene: soft gradients show their steps sooner than busy pictures.
const FILMS = { lanterns: ['lanterns', 30], koi: ['koiPond', 31], lava: ['lavaLamp', 28] };
const asked = process.argv.slice(2), names = asked.length ? asked : Object.keys(FILMS);
const { outputFiles } = await build({ entryPoints: ['src/demos/films.ts'], bundle: true, write: false, format: 'iife', globalName: 'films' });
fs.mkdirSync('src/demos/clips', { recursive: true });

const b = await chromium.launch();
async function film(name, shape) {
  const [scene, crf] = FILMS[name], [w, h] = SHAPES[shape], out = `src/demos/clips/${name}-${shape}.mp4`;
  const pg = await b.newPage();
  await pg.addScriptTag({ content: outputFiles[0].text });
  const loop = await pg.evaluate(([w, h]) => {
    window.c = Object.assign(document.createElement('canvas'), { width: w, height: h });
    window.x = window.c.getContext('2d', { willReadFrequently: true });
    return window.films.LOOP;
  }, [w, h]);
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', FPS, '-i', '-',
    '-vf', 'scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p', '-c:v', 'libx264', '-preset', 'slower', '-crf', crf, '-profile:v', 'high',
    '-g', FPS * 2, '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', '-an', out].map(String), { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let f = 0; f < loop * FPS; f++) {
    const jpeg = await pg.evaluate(([scene, w, h, t]) => { window.films[scene](window.x, w, h, t); return window.c.toDataURL('image/jpeg', 0.96).split(',')[1]; }, [scene, w, h, f / FPS]);
    if (!ff.stdin.write(Buffer.from(jpeg, 'base64'))) await once(ff.stdin, 'drain');
  }
  ff.stdin.end();
  const [code] = await once(ff, 'close');
  if (code) throw new Error(`ffmpeg failed on ${out}`);
  await pg.close();
  console.log(`${out}: ${Math.round(fs.statSync(out).size / 1024)} KB`);
}
const jobs = names.flatMap(n => Object.keys(SHAPES).map(s => [n, s]));
await Promise.all([0, 1, 2].map(async () => { for (let j; (j = jobs.shift());) await film(...j); }));
await b.close();
