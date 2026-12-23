// What the build ships and what the project installs (PLAN 11 and 13, roadmap 1.15):
// every direct package is used, React and the presets sit in their own chunks, an error in production
// reaches the console (desktop and phone), and `npm run dev` opens the app.
//   node scripts/build-check.mjs [distDir]
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = path.resolve(import.meta.dirname, '..');
const dir = path.resolve(process.argv[2] || 'dist');
const fails = [], r = {};

// --- Packages: each must be named by a source file, a script, the build config or the CSS.
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
const deps = Object.keys(pkg.dependencies), dev = Object.keys(pkg.devDependencies);
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const files = [...walk(path.join(root, 'src')), ...walk(path.join(root, 'scripts')), path.join(root, 'vite.config.ts')]
  .filter(f => /\.(tsx?|mjs|css)$/.test(f) && f !== import.meta.filename);
const code = files.map(f => fs.readFileSync(f, 'utf8')).join('\n');
const byTool = {
  typescript: /\btsc\b/.test(pkg.scripts.lint), // the type check
  terser: /minify: 'terser'/.test(code), // vite loads it by name
  '@types/node': /\bprocess\./.test(code), // the build config's types
};
// A package's types are used when the package is.
const used = n => byTool[n] || (n.startsWith('@types/') && deps.includes(n.slice(7))) || new RegExp(`(from|import|require\\(|@import|url\\()\\s*['"]${n.replace(/[/\\^$*+?.()|[\]{}-]/g, '\\$&')}(/[^'"]*)?['"]`).test(code);
r.packages = { runtime: deps.length, dev: dev.length, installed: Object.keys(lock.packages).filter(k => k && !lock.packages[k].optional).length };
r.unused = [...deps, ...dev].filter(n => !used(n));
r.inBoth = deps.filter(n => dev.includes(n));
const inApp = files.filter(f => f.startsWith(path.join(root, 'src'))).map(f => fs.readFileSync(f, 'utf8')).join('\n');
r.runtimeNotInApp = deps.filter(n => !new RegExp(`from ['"]${n}[/'"]`).test(inApp));
if (r.unused.length) fails.push(`packages nothing uses: ${r.unused.join(', ')}`);
if (r.inBoth.length) fails.push(`in dependencies and devDependencies: ${r.inBoth.join(', ')}`);
if (r.runtimeNotInApp.length) fails.push(`in dependencies but not in the app: ${r.runtimeNotInApp.join(', ')}`);

// --- Chunks: vite warns at 500 kB, and a change to the app should not re-send React.
const assets = path.join(dir, 'assets');
const js = fs.readdirSync(assets).filter(f => f.endsWith('.js')).map(f => ({ f, src: fs.readFileSync(path.join(assets, f)) }));
const kb = b => Math.round(b.length / 10) / 100;
r.chunksKB = Object.fromEntries(js.map(({ f, src }) => [f.replace(/-[\w-]{8}\.js$/, ''), kb(src)]));
r.gzipKB = Math.round(js.reduce((n, { src }) => n + zlib.gzipSync(src).length, 0) / 10) / 100;
// A string only react-dom's client has.
r.reactDomIn = js.filter(({ src }) => src.includes('__reactContainer$')).map(({ f }) => f.replace(/-[\w-]{8}\.js$/, ''));
if (r.reactDomIn.join() !== 'vendor-react') fails.push(`react-dom is in ${r.reactDomIn.join(', ') || 'no chunk'}, not vendor-react`);
// The presets (1.17) are data: out of the app's chunk, and asked for by the page itself, beside
// the app, so the first tap waits for nothing more. One name from each list, as the source has it.
const lists = ['scanPatterns', 'patches', 'dronePatches', 'dronePresets', 'sequencerPresets'].map(f => fs.readFileSync(path.join(root, `src/presets/${f}.ts`), 'utf8').match(/description: "([^"]+)"/)[1]);
r.presetsIn = [...new Set(lists.flatMap(d => { const at = js.filter(({ src }) => src.includes(d)); return at.length ? at.map(({ f }) => f) : ['no chunk']; }))];
if (r.presetsIn.length !== 1 || !r.presetsIn[0].startsWith('presets-')) fails.push(`presets are in ${r.presetsIn.join(', ')}, not in one chunk of their own`);
else if (!new RegExp(`rel="modulepreload"[^>]*${r.presetsIn[0]}`).test(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'))) fails.push('index.html does not preload the presets chunk, so the first tap waits for it');
for (const [f, n] of Object.entries(r.chunksKB)) if (n > 500) fails.push(`${f} is ${n} kB, over 500`);

// --- In a browser: an error in the built app is in the console, and dev starts.
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' };
const srv = http.createServer((q, s) => {
  const p = path.join(dir, decodeURIComponent(q.url.split('?')[0]));
  const f = fs.existsSync(p) && fs.statSync(p).isFile() ? p : path.join(dir, 'index.html');
  s.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(s);
}).listen(0);

const browser = await chromium.launch();
// Opens the app, refuses it the camera, and returns what the console said about it.
const visit = async (url, opts) => {
  const ctx = await browser.newContext(opts), pg = await ctx.newPage(), errors = [], pageErrors = [];
  await pg.route(/googletagmanager|google-analytics|googleapis/, q => q.abort());
  pg.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  pg.on('pageerror', e => pageErrors.push(String(e)));
  pg.on('dialog', d => d.dismiss());
  await pg.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new Error('camera refused by the check'));
  });
  await pg.goto(url);
  await pg.waitForSelector('button[title="Optical Settings"]', { timeout: 30_000 });
  await pg.evaluate(() => document.querySelector('button[title="Optical Settings"]').click());
  await pg.waitForFunction(() => [...document.querySelectorAll('p')].some(p => p.textContent === 'Live Camera'), null, { timeout: 10_000 });
  await pg.evaluate(() => [...document.querySelectorAll('p')].find(p => p.textContent === 'Live Camera').click());
  await pg.waitForTimeout(500);
  await ctx.close();
  return { cameraErrors: errors.filter(e => e.includes('camera refused by the check')).length, pageErrors };
};

const { defaultBrowserType, ...phone } = devices['iPhone 13'];
const sizes = { desktop: { viewport: { width: 1440, height: 900 } }, phone };
r.built = {};
for (const [name, opts] of Object.entries(sizes)) {
  const v = r.built[name] = await visit(`http://localhost:${srv.address().port}/`, opts);
  if (v.cameraErrors !== 1) fails.push(`${name}: a refused camera logged ${v.cameraErrors} console errors, not 1`);
  if (v.pageErrors.length) fails.push(`${name}: ${v.pageErrors[0]}`);
}

// Its own process group, so stopping it also stops the server npm started.
const t0 = Date.now();
const p = spawn('npm', ['run', 'dev', '--', '--port', '0'], { cwd: root, detached: true, env: { ...process.env, NO_COLOR: '1' } });
try {
  const url = await new Promise((ok, no) => {
    let out = '';
    const on = d => { out += d; const m = out.match(/http:\/\/localhost:\d+\/?/); if (m) ok(m[0]); };
    p.stdout.on('data', on); p.stderr.on('data', on);
    p.on('close', c => no(new Error(`exit ${c}: ${out.trim().slice(-300)}`)));
    setTimeout(() => no(new Error(`no address after 30 s: ${out.slice(-300)}`)), 30_000).unref();
  });
  r.devStartMs = Date.now() - t0;
  r.dev = await visit(url, sizes.desktop);
  if (r.dev.pageErrors.length) fails.push(`dev: ${r.dev.pageErrors[0]}`);
} catch (e) {
  fails.push(`npm run dev did not open the app: ${e.message}`);
} finally {
  try { process.kill(-p.pid, 'SIGTERM'); } catch { /* already gone */ }
}
await browser.close();
srv.close();

console.log(JSON.stringify(r, null, 2));
if (fails.length) { console.error('FAIL\n- ' + fails.join('\n- ')); process.exit(1); }
console.log('pass');
