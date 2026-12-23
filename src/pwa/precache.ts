import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

// Kept once picked, not up front: a visitor on a phone may never play them.
const ON_DEMAND = /\.(mp4|webm|mov|mp3|m4a|ogg|wav)$/;
// Only other sites ask for the share picture.
const LEFT_OUT = /^(sw\.js|share-.*|(.*\/)?\..*)$/;

/** Writes `dir`/sw.js: src/pwa/sw.js with the name and hash of every file in the build. */
export function writeServiceWorker(dir: string) {
  const files: Record<string, string> = {}, onDemand: string[] = [];
  for (const f of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!f.isFile()) continue;
    const at = path.join(f.parentPath, f.name), name = path.relative(dir, at).split(path.sep).join('/');
    if (LEFT_OUT.test(name)) continue;
    if (ON_DEMAND.test(name)) onDemand.push(`/${name}`);
    else files[name === 'index.html' ? '/' : `/${name}`] = `sha256-${createHash('sha256').update(fs.readFileSync(at)).digest('base64')}`;
  }
  const sorted = Object.fromEntries(Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1)));
  const template = fs.readFileSync('src/pwa/sw.js', 'utf8');
  // A kept page keeps the headers it came with, so new headers are a new version as well.
  const version = createHash('sha256').update(JSON.stringify([sorted, onDemand.sort()]) + template + fs.readFileSync('firebase.json', 'utf8')).digest('hex').slice(0, 12);
  const build = JSON.stringify({ version, files: sorted, onDemand }, null, 2);
  fs.writeFileSync(path.join(dir, 'sw.js'), template.replace('= __BUILD__;', () => `= ${build};`));
}

/** After a build, when public/ and the bundle are both in place. */
export function serviceWorker(): Plugin {
  let dir = 'dist';
  return {
    name: 'service-worker',
    apply: 'build',
    configResolved(config) { dir = path.resolve(config.root, config.build.outDir); },
    closeBundle() { writeServiceWorker(dir); },
  };
}
