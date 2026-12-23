// Fetches the pictures that the Apple workflow took of the apps, out of its log:
//   node scripts/native/pictures.mjs <job id> <folder>
// The job's id: gh api repos/<owner>/<name>/actions/runs/<run>/jobs --jq '.jobs[].id'
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const [job, folder] = process.argv.slice(2);
if (!job || !folder) { console.error('node scripts/native/pictures.mjs <job id> <folder>'); process.exit(2); }
const log = execFileSync('gh', ['api', `repos/{owner}/{repo}/actions/jobs/${job}/logs`], { encoding: 'utf8', maxBuffer: 2 ** 28 });
const parts = {};
for (const [, name, part] of log.matchAll(/^\S+ picture ([\w-]+) ([A-Za-z0-9+/=]+)\r?$/gm)) (parts[name] ??= []).push(part);
fs.mkdirSync(folder, { recursive: true });
for (const [name, lines] of Object.entries(parts)) {
  const file = path.join(folder, `${name}.jpg`), data = Buffer.from(lines.join(''), 'base64');
  if (data[0] !== 0xff || data[1] !== 0xd8 || data.at(-1) !== 0xd9) throw new Error(`${name} came through broken`);
  fs.writeFileSync(file, data);
  console.log(file, data.length);
}
if (!Object.keys(parts).length) { console.error('no pictures in that log'); process.exit(1); }
