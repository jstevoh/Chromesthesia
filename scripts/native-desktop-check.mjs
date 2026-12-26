// The desktop plug-in (native/desktop, roadmap 2.75) without a host or a Mac, a minute. What Steinberg's tests, Apple's
// auval and a host see of it is tried in its own workflow, desktop.yml, which downloads the formats' code; this doesn't.
//   itself      its own tests: a song opens as it was saved to the last digit, the same song gives the same samples, a
//               damaged song does no harm, every patch sounds while a key is held, the window's controls work
//   controls    each has the address, name, group, range and choices of the app's plug-in (Controls.swift), so that
//               both follow the same automation
//   patches     each one that the web has too gives the engine the numbers that the web's gives it
//   node scripts/native-desktop-check.mjs
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { root } from './patch-app.mjs';
import { ENGINE_KEYS, PATCHES, buildEngine, savedPatch, scoreOf, trimOf, work } from './native/engine.mjs';
import { EFFECTS_FILE } from './native/resources.mjs';

const run = promisify(execFile), fails = [], need = (ok, what) => { if (!ok) fails.push(what); };
const from = path.join(root, 'native/desktop'), to = path.join(work, 'desktop');
const flags = ['-DFORMATS=OFF', '-DCMAKE_CXX_COMPILER=clang++', '-DCMAKE_C_COMPILER=clang', '-DCMAKE_COMPILE_WARNING_AS_ERROR=ON'];
const tool = buildEngine();
try {
  execFileSync('cmake', ['-S', from, '-B', to, ...flags], { stdio: 'pipe' });
  execFileSync('cmake', ['--build', to, '--parallel', '4', '--target', 'chroma-desktop-test'], { stdio: 'pipe' });
} catch (e) {
  console.error(`${e.stdout ?? ''}${e.stderr ?? e}`);
  throw new Error('the desktop plug-in does not build');
}
const test = path.join(to, 'chroma-desktop-test'), ask = async (...what) => (await run(test, what, { maxBuffer: 1 << 26 })).stdout;
const itself = run(test, []).catch(e => { fails.push(`its own tests fail:\n${e.stdout}${e.stderr}`); return e; });

// ---------- controls ----------
{
  // The list of the app's plug-in is in one of these: it moves to the kit with the ChromaGlass work (2.77).
  const kit = path.join(root, 'native/apple/ChromaKit/Sources'), file = ['ChromaKit', 'ChromaUnit'].map(k => path.join(kit, k, 'Controls.swift')).find(f => fs.existsSync(f));
  const swift = fs.readFileSync(file, 'utf8').split('static let all: [Control]')[1].split('static let byAddress')[0];
  const params = new Map([...fs.readFileSync(path.join(root, 'native/core/include/chroma_params.h'), 'utf8').matchAll(/ P\((\d+),\s*\w+,\s*"([\w.]+)",\s*(\d+), ([-\d.]+), ([-\d.]+), /g)].map(([, id, key, count, min, max]) => [key, { id: +id, count: +count, min: +min, max: +max }]));
  const theirs = [];
  const add = (group, name, key, rest = '', nth = null) => {
    const p = params.get(key), list = /words: \[([^\]]*)\]/.exec(rest), range = /(-?[\d.]+?)\.\.\.(-?[\d.]+)/.exec(rest);
    if (!p) return need(false, `${key} is no parameter`);
    theirs.push({ address: p.id << 8 | (p.count === 1 ? 0 : nth ?? 255), group, name, key, range: range ? [+range[1], +range[2]] : null, param: [p.min, p.max], words: /words: offOn/.test(rest) ? 'Off,On' : list ? list[1].replaceAll('"', '').replaceAll(', ', ',') : null });
  };
  let read = 0;
  for (const [, group, name, key, rest] of swift.matchAll(/Control\("(\w+)", "([^"]+?)", "([\w.]+)"((?:, [^()]*?)?)\)/g)) {
    read++;
    if (name === 'Color \\($0 + 1)') { for (let n = 0; n < params.get(key).count; n++) add(group, `Color ${n + 1}`, key, rest, n); continue; }
    if (name.includes('\\(voice')) for (let v = 0; v < 4; v++) add(group, name.replace('\\(voice + 1)', v + 1), key, rest, v);
    else if (!name.includes('\\(')) add(group, name, key, rest);
  }
  // "Picture to Sound": a list of names and keys, with the parameter's choices as words.
  const traits = new Map([.../let traits = \[(.*?)\]/.exec(swift)[1].matchAll(/"(\w+)": "([^"]+)"/g)].map(([, was, now]) => [was, now]));
  const choices = /TRAIT_NAMES\[\] = \{(.*?)\}/.exec(fs.readFileSync(path.join(root, 'native/core/src/params.cpp'), 'utf8'))[1].replaceAll('"', '').split(', ');
  for (const [, name, key] of /all \+= \[(\("Pitch", "frequency"\).*?)\]\.map/.exec(swift)[1].matchAll(/\("([\w ]+)", "(\w+)"\)/g)) {
    add('Picture to Sound', `${name} from`, `voiceMappings.${key}`);
    theirs.at(-1).words = choices.map(c => traits.get(c) ?? c[0].toUpperCase() + c.slice(1)).join(',');
  }
  const rack = /let rack = \[([\s\S]*?)\]/.exec(swift)[1];
  for (const [, key, name] of rack.matchAll(/\("(\w+)", "(\w+)"\)/g)) add('Rack', `Rack ${name}`, `rack.${key}`);
  for (const slot of JSON.parse(fs.readFileSync(EFFECTS_FILE, 'utf8'))) {
    add('Effects', slot.name, `${slot.id}Effect`);
    theirs.at(-1).words = slot.effects.map(e => e.name).join(',');
    for (let k = 0; k < params.get(`${slot.id}Params`).count; k++) add('Effects', `${slot.name} ${k + 1}`, `${slot.id}Params`, '', k);
  }
  const made = (swift.match(/Control\("/g) ?? []).length; // four of them are the loops of Picture to Sound, the rack and the effects
  need(read + 4 === made, `${read} of the ${made} lines of Controls.swift were read`);
  const mine = new Map((await ask('controls')).trim().split('\n').map(line => { const [address, group, name, min, max, , words] = line.split('|'); return [+address, { group, name, min: +min, max: +max, words }]; }));
  need(theirs.length > 130 && new Set(theirs.map(c => c.address)).size === theirs.length, `${theirs.length} controls were read from Controls.swift`);
  for (const c of theirs) {
    const m = mine.get(c.address);
    if (!m) { need(false, `${c.group}: ${c.name} (${c.address}) is not in the desktop plug-in`); continue; }
    need(m.group === c.group && m.name === c.name, `${c.address} is ${m.group}: ${m.name} on the desktop and ${c.group}: ${c.name} in the app`);
    if (c.words) need(m.words === c.words, `${c.name} offers ${m.words} on the desktop and ${c.words} in the app`);
    else if (c.range ?? !m.words) { const [min, max] = c.range ?? c.param; need(m.min === min && m.max === max, `${c.name} goes from ${m.min} to ${m.max} on the desktop and from ${min} to ${max} in the app`); }
  }
  for (const [address, m] of mine) need(theirs.some(c => c.address === address), `${m.group}: ${m.name} (${address}) is not in the app's plug-in`);
  console.log(`controls    ${mine.size} on the desktop, ${theirs.length} in the app's plug-in, by address, name, range and choices`);
}

// ---------- patches ----------
{
  const numbers = JSON.parse(await ask('numbers')), keys = [...ENGINE_KEYS], blank = path.join(work, 'blank.rgba');
  fs.writeFileSync(blank, Buffer.alloc(16 * 9 * 4, 255));
  let compared = 0;
  await Promise.all(PATCHES.map(async (patch, i) => {
    const mine = numbers[patch.name], score = path.join(work, `desktop-${i}.txt`);
    if (!mine) return need(false, `the desktop has no patch ${patch.name}`);
    const set = scoreOf(savedPatch(patch)), named = new Set(set.map(l => l.split(' ')[1]));
    fs.writeFileSync(score, [...set, `set scannerTrim 0 ${trimOf(patch.name)}`, ...keys.map(k => `tell ${k}`)].join('\n'));
    const told = JSON.parse((await run(tool, ['sound', score, blank, '16', '9', `${score}.f32`])).stdout).told;
    keys.forEach((key, k) => {
      if (!named.has(key) && key !== 'scannerTrim') return; // the web leaves it alone
      const want = Array.isArray(told[k]) ? told[k] : [told[k]], got = mine[key];
      compared += want.length;
      const at = want.findIndex((v, n) => Math.abs(v - got[n]) > 1e-5 * Math.max(1, Math.abs(v))); // told with six digits
      need(at < 0, `${patch.name}: ${key} ${at} is ${got[at]} on the desktop and ${want[at]} on the web`);
    });
  }));
  need(Object.keys(numbers).length > PATCHES.length && compared > 5000, `${Object.keys(numbers).length} patches and ${compared} numbers were compared`);
  console.log(`patches     ${Object.keys(numbers).length}, of which ${PATCHES.length} are the web's too, ${compared} numbers the same as the web's`);
}

console.log(`itself      ${(await itself).stdout.trim().split('\n').join('\n            ')}`);
if (fails.length) { console.error(`\nFAIL  ${fails.length}\n${fails.slice(0, 30).join('\n')}`); process.exit(1); }
console.log('\nThe desktop plug-in is the app\'s plug-in, and its patches are the web\'s.');
