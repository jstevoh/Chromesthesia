// The live site's response headers, read from firebase.json the way Firebase Hosting applies
// them: every rule whose "source" matches the requested path counts, in order, and a later
// rule's header replaces an earlier one's. The rewrite to index.html doesn't change the path.
//   headersFor(path, config)   the headers for one path
//   node --import ./scripts/live-headers.mjs some-check.mjs
//       with LIVE_HEADERS=1, every http server that script makes sends them; check-all.mjs
//       does this for each check that serves dist/, so all of them run under the policy
import fs from 'node:fs';
import http from 'node:http';

const live = JSON.parse(fs.readFileSync(new URL('../firebase.json', import.meta.url), 'utf8'));

/** The globs firebase.json uses: "**" for anything, "*" for anything but a slash. */
function matches(glob, path) {
  if (/[?[\]{}!()@+]/.test(glob)) throw new Error(`live-headers.mjs can't read the pattern ${glob}`);
  const re = glob.split(/(\*\*|\*)/).map(p => (p === '**' ? '.*' : p === '*' ? '[^/]*' : p.replace(/[.^$|\\]/g, '\\$&'))).join('');
  return new RegExp(`^${re}$`).test(path);
}

export function headersFor(url, config = live) {
  const path = url.split(/[?#]/)[0], out = new Map();
  for (const rule of config.hosting.headers ?? []) {
    if (!rule.source) throw new Error('live-headers.mjs reads only "source" rules');
    if (matches(rule.source, path)) for (const { key, value } of rule.headers) out.set(key.toLowerCase(), value);
  }
  return Object.fromEntries(out);
}

if (process.env.LIVE_HEADERS) {
  const make = http.createServer;
  http.createServer = (answer) => make((q, s) => {
    for (const [k, v] of Object.entries(headersFor(q.url))) s.setHeader(k, v);
    answer(q, s);
  });
}
