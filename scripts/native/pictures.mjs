// Fetches the pictures that the Apple workflow took of the apps, out of its log:
//   node scripts/native/pictures.mjs <job id> <folder>
// The job's id: gh api repos/<owner>/<name>/actions/runs/<run>/jobs --jq '.jobs[].id'
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const [job, folder] = process.argv.slice(2);
if (!job || !folder) { console.error('node scripts/native/pictures.mjs <job id> <folder>'); process.exit(2); }
const log = execFileSync('gh', ['api', `repos/{owner}/{repo}/actions/jobs/${job}/logs`], { encoding: 'utf8', maxBuffer: 2 ** 28 }).replaceAll('\uFEFF', ''); // the log has these marks in its middle too
const parts = {}, sizes = Object.fromEntries([...log.matchAll(/^\S+ picture ([\w-]+) of (\d+) bytes/gm)].map(m => [m[1], +m[2]]));
for (const [, name, part] of log.matchAll(/^\S+ picture ([\w-]+) ([A-Za-z0-9+/=]+)\r?$/gm)) (parts[name] ??= []).push(part);
fs.mkdirSync(folder, { recursive: true });
for (const [name, lines] of Object.entries(parts)) {
  const file = path.join(folder, `${name}.jpg`), data = Buffer.from(lines.join(''), 'base64');
  if (data.length !== sizes[name]) console.error(`${name} came through broken: ${data.length} of ${sizes[name]} bytes`);
  fs.writeFileSync(file, data);
  console.log(file, data.length);
}
if (!Object.keys(parts).length) { console.error('no pictures in that log'); process.exit(1); }
