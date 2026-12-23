// Asks the live site for every file in the build until all of them match, so a green
// deploy means people get this build. The page must also carry the content security policy
// firebase.json gives it.
//   node scripts/confirm-live.mjs https://chromesthesia.web.app dist [seconds to wait]
import fs from 'node:fs';
import path from 'node:path';
import { headersFor } from './live-headers.mjs';

const [site, dist, seconds = '120'] = process.argv.slice(2);
// Dotfiles are not deployed (firebase.json's "ignore").
const files = fs.readdirSync(dist, { recursive: true, withFileTypes: true })
  .filter(f => f.isFile()).map(f => path.relative(dist, path.join(f.parentPath, f.name)).split(path.sep).join('/'))
  .filter(f => !f.split('/').some(p => p.startsWith('.')));
if (!files.includes('index.html')) {
  console.error(`No index.html in ${dist}`);
  process.exit(1);
}

const policy = headersFor('/')['content-security-policy'] ?? null;
// Hosting answers a missing file with the page and a 200, so compare the bytes.
async function differs(file) {
  try {
    const url = new URL(file === 'index.html' ? '/' : `/${file}`, site);
    const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(15_000) });
    if (file === 'index.html' && r.headers.get('content-security-policy') !== policy) return true;
    return !r.ok || !Buffer.from(await r.arrayBuffer()).equals(fs.readFileSync(path.join(dist, file)));
  } catch {
    return true;
  }
}

const end = Date.now() + Number(seconds) * 1000;
let left = files;
for (;;) {
  const bad = await Promise.all(left.map(differs));
  left = left.filter((_, i) => bad[i]);
  if (!left.length) {
    console.log(`${site} serves this build: ${files.length} of ${files.length} files match${policy ? ', with its security policy' : ''}`);
    process.exit(0);
  }
  if (Date.now() >= end) break;
  await new Promise(done => setTimeout(done, Math.min(5000, Number(seconds) * 250)));
}
console.error(`${site} does not serve this build: ${left.length} of ${files.length} files differ (${left.join(', ')})`);
process.exit(1);
