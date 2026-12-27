// The native apps' patches and parameters against the web's, no browser, seconds:
//   patches     native/apple's file (and its demo videos) is what scripts/native/resources.mjs makes of src today
//   drones      the same for its drone presets and scenes, and the drone sequencer's sequences
//   parameters  each one of the engine's is a field of the saved format, and takes the values
//               the format takes: both its ends and what lies past them
//   choices     every name a menu offers is one the engine knows, and the other way round
//   effects     the app's menus of them are the web's of today, word for word
//   looks       so are its palettes and background filters
//   controls    every slider and menu in native/apple/App has a number of the engine, and stays in its range
//   ids         no parameter has moved since the first release (scripts/fixtures/native-params.json)
//   node scripts/native-patches-check.mjs
import fs from 'node:fs';
import path from 'node:path';
import { load, root } from './patch-app.mjs';
import { DRONE_FILE, EFFECTS_FILE, FILMS, LEGEND_FILE, LOOK_FILE, NOTICES_FILE, PATCH_FILE, SCAN_FILE, SEQUENCE_FILE, droneFile, effectsFile, legendFile, lookFile, noticesFile, patchFile, scanFile, sequenceFile } from './native/resources.mjs';

const { PATCH, SETTINGS } = load('patch/patchFormat.ts'), fails = [], need = (ok, what) => { if (!ok) fails.push(what); };
for (const [from, to] of FILMS) need(fs.existsSync(to) && fs.readFileSync(from).equals(fs.readFileSync(to)), `${to} is not the web's demo video: run node scripts/native/resources.mjs patches`);
need(fs.readFileSync(PATCH_FILE, 'utf8') === patchFile(), 'the native patches are not today\'s: run node scripts/native/resources.mjs patches');
need(fs.readFileSync(DRONE_FILE, 'utf8') === droneFile(), 'the native drones are not today\'s: run node scripts/native/resources.mjs patches');
need(fs.readFileSync(SEQUENCE_FILE, 'utf8') === sequenceFile(), 'the native sequences are not today\'s: run node scripts/native/resources.mjs patches');
console.log(`patches     ${JSON.parse(fs.readFileSync(PATCH_FILE)).length}, drones ${JSON.parse(fs.readFileSync(DRONE_FILE)).length}, sequences ${JSON.parse(fs.readFileSync(SEQUENCE_FILE)).length}`);
need(fs.readFileSync(EFFECTS_FILE, 'utf8') === effectsFile(), 'the native menus of the effects are not today\'s: run node scripts/native/resources.mjs patches');
need(fs.readFileSync(LOOK_FILE, 'utf8') === lookFile(), 'the native palettes and filters are not today\'s: run node scripts/native/resources.mjs patches');
need(fs.readFileSync(LEGEND_FILE, 'utf8') === legendFile(), 'the native legend is not today\'s: run node scripts/native/resources.mjs patches');
need(fs.readFileSync(NOTICES_FILE, 'utf8') === noticesFile(), 'the app does not show native/THIRD-PARTY.md as it is: run node scripts/native/resources.mjs patches');

const header = fs.readFileSync(path.join(root, 'native/core/include/chroma_params.h'), 'utf8');
const params = [...header.matchAll(/ P\((\d+),\s*(\w+),\s*"([\w.]+)",\s*(\d+), ([-\d.]+), ([-\d.]+), ([-\d.]+)\)/g)].map(([, id, NAME, key, count, min, max, usual]) => ({ id: +id, NAME, key, count: +count, min: +min, max: +max, usual: +usual }));
need(params.length === (header.match(/ P\(\d/g) ?? []).length && params.length > 40, 'the parameter table was not read');
const fields = { ...PATCH, ...SETTINGS }, source = fs.readFileSync(path.join(root, 'native/core/src/params.cpp'), 'utf8');
const listed = (name) => [...(new RegExp(`${name}\\[\\] = \\{([^}]*)\\}`).exec(source)?.[1] ?? '').matchAll(/"([^"]*)"/g)].map(m => m[1]);
const { SCALES } = load('lib/perceptual.ts');
const choices = {
  pitchMode: listed('PITCH_MODES'), hueWheel: listed('HUE_WHEELS'), colourMode: listed('COLOUR_MODES'), voiceWaveShapes: listed('WAVE_NAMES'),
  'rack.model': listed('RACK_NAMES'), 'rack.bed': listed('RACK_NAMES'), 'rack.cables.from': listed('CABLE_FROM_NAMES'), 'rack.cables.to': listed('CABLE_TO_NAMES'),
  scaleName: [...fs.readFileSync(path.join(root, 'native/core/src/pitch.cpp'), 'utf8').matchAll(/^ {2}\{"([^"]+)", \d+, \{([\d, ]+)\}\}/gm)].map(m => { need(`${SCALES[m[1]]}` === m[2].replaceAll(' ', ''), `the scale ${m[1]} has other notes`); return m[1]; }),
};
choices['droneVoices.type'] = choices['droneSequencerVoices.type'] = listed('HELD_WAVE_NAMES'); choices.droneLfoTarget = listed('LFO_TARGETS');
for (const end of ['from', 'to']) choices[`droneRack.cables.${end}`] = choices[`seqRack.cables.${end}`] = choices[`rack.cables.${end}`];
for (const slot of ['character', 'movement', 'diffusion', 'texture']) choices[`${slot}Effect`] = choices[`drone${slot[0].toUpperCase()}${slot.slice(1)}Effect`] = choices[`seq${slot[0].toUpperCase()}${slot.slice(1)}Effect`] = load('lib/choices.ts')[`${slot.toUpperCase()}_EFFECTS`].map(e => e.id); // check:native-effects has the engine's
// What the app sets beside a patch, which no saved patch holds: a preset's trim in dB (levels.ts).
const APPS_OWN = ['scannerTrim', 'droneTrim'];
// What a voice can follow in the app and not on the web, which leaves out a list with one of these (check:native-surface).
const APPS_TRAITS = ['edges', 'texture', 'size'];
// Settings of a patch that only the app has (Engine.ownKeys): no field of the web's format, but held to the engine's.
const ONLY_IN_APP = ['soundMode', 'landscapeReach', 'landscapeSmooth', 'scoreRows', 'scoreLow', 'scoreOctaves', 'scoreTime', 'scoreSynced', 'scoreDirection', 'scoreDetail', 'scoreFade', 'scoreWidth', 'colourCount', 'colourSpread', 'colourTone', 'colourOn', 'playOnMotion', 'motionAmount', 'motionBend', 'motionPan'];
choices.soundMode = listed('SOUND_MODES'); choices.scoreRows = listed('SCORE_ROWS_NAMES').map(Number); choices.scoreDirection = listed('SCORE_DIRECTIONS');
const shipped = JSON.parse(fs.readFileSync(PATCH_FILE)), drones = JSON.parse(fs.readFileSync(DRONE_FILE)), sequences = JSON.parse(fs.readFileSync(SEQUENCE_FILE)), withCables = (all, key) => all.map(p => p.data[key]).find(r => r?.cables?.length);
const readable = { ...shipped[0].data, rack: shipped.find(p => p.data.rack?.cables?.length === 4)?.data.rack, droneVoices: load('audio/droneDefaults.ts').defaultDroneVoices(), droneRack: withCables(drones, 'droneRack'), seqRack: withCables(sequences, 'seqRack'), droneSequencerVoices: sequences[0].data.droneSequencerVoices };
need(readable.rack, 'no patch with four cables is left to read with');
need(readable.droneRack && readable.seqRack, 'no drone or no sequence with a cable is left to read with');
for (const p of params) {
  if (ONLY_IN_APP.includes(p.key) && choices[p.key]) need(choices[p.key].length === p.max + 1, `${p.key} has ${choices[p.key].length} names for 0 to ${p.max}`);
  if ([...APPS_OWN, ...ONLY_IN_APP].includes(p.key)) { need(!(p.key in fields), `${p.key} is in the saved format after all`); continue; }
  const [key, part, last] = p.key.split('.'), field = fields[key];
  need(field, `${p.key} is no field of the saved format`);
  if (!field) continue;
  // One value of the parameter, read by the saved format.
  const read = (v) => {
    if (last && !Array.isArray(readable[key])) return field({ ...readable[key], [part]: readable[key][part].map(one => ({ ...one, [last]: v })) })?.[part]?.[0][last];
    if (key === 'droneRack' || key === 'seqRack') return field({ ...readable[key], [part]: v })?.[part];
    if (key === 'rack') return p.key === 'rack.model' && v === 'none' ? field(null) ?? 'none' : field({ ...readable[key], [part]: v })?.[part];
    if (last) return field(readable[key].map(one => ({ ...one, [part]: { ...one[part], [last]: v } })))?.[0][part][last];
    if (p.count === 64) return field(readable[key].map(one => ({ ...one, [part]: new Array(16).fill(v) })))?.[0][part][0]; // a value for each step
    if (part) return field(readable[key].map(one => ({ ...one, [part]: v })))?.[0][part];
    if (key.endsWith('Params')) return field({ any: v })?.any;
    const out = field(p.count > 1 ? new Array(p.count).fill(v) : v);
    return p.count > 1 ? out?.[0] : out;
  };
  const names = key === 'voiceMappings' ? listed('TRAIT_NAMES') : choices[p.key];
  if (names) {
    need(names.length === p.max + 1, `${p.key} has ${names.length} names for 0 to ${p.max}`);
    for (const n of names) need(APPS_TRAITS.includes(n) ? read(n) === undefined : read(n) === n, `${p.key}: the saved format ${APPS_TRAITS.includes(n) ? 'knows' : 'doesn\'t know'} "${n}"`);
  } else if (read(true) === true) need(p.min === 0 && p.max === 1, `${p.key} is a switch`);
  // More than the web's 16 points are the app's own: the web opens such a patch with its most.
  else if (p.key === 'voiceCount') need(p.max === 32 && read(p.min) === p.min && [16, 24, 32].every(n => read(n) === 16), 'the web does not open a patch with more points than it has');
  else { need(read(p.min) === p.min && read(p.max) === p.max, `${p.key} runs past the saved format's range`); need(read(p.min - 1e4) === p.min && read(p.max + 1e5) === p.max, `${p.key} stops short of the saved format's range`); }
}
need(Object.keys(SCALES).length === choices.scaleName.length, 'a scale is missing');
const waves = [...load('lib/choices.ts').WAVE_TABLES ? Object.keys(load('lib/choices.ts').WAVE_TABLES) : []];
need(waves.length && waves.every(w => choices.voiceWaveShapes.includes(w)), 'a wave is missing');
const { RACK_MODELS } = load('rack/settings.ts'), { CABLE_FROM, CABLE_TO } = load('rack/cables.ts');
for (const [key, all] of [['rack.model', RACK_MODELS], ['rack.cables.from', CABLE_FROM], ['rack.cables.to', CABLE_TO]]) need(all.every(name => choices[key].includes(name)), `${key} is missing one of ${all}`);
// The app's own patches, with more points or a drone and a sequence of their own too, where the web's shipped patches
// are the scanner's alone: every setting is one that the engine or the web's format reads as it stands.
const own = JSON.parse(fs.readFileSync(path.join(root, 'native/apple/ChromaKit/Sources/ChromaKit/Resources/app-patches.json')));
for (const { name, data, trim, showpiece } of own) {
  need(typeof trim === 'number' && [undefined, true].includes(showpiece), `${name}: its trim is ${trim}, or showpiece is ${showpiece}, not true or left out`);
  need(name && data.patchName === name && !shipped.some(p => p.name === name), `${name}: its patchName is ${data.patchName}, or the web has one of that name`);
  need(ONLY_IN_APP.some(key => key in data) || data.voiceCount > 16 || data.isDroneEnabled || data.isDroneSequencerEnabled || data.voiceMappings?.some(m => Object.values(m).some(t => APPS_TRAITS.includes(t))), `${name} plays nothing that only the app can: it belongs in the web's list`);
  for (const [key, v] of Object.entries(data)) {
    const p = params.find(p => p.key === key);
    if (ONLY_IN_APP.includes(key)) need(choices[key] ? choices[key].includes(v) : p.count > 1 ? v.length === p.count && v.every(on => typeof on === 'boolean') : typeof v === (/Synced$|^playOn/.test(key) ? 'boolean' : 'number') && +v >= p.min && +v <= p.max, `${name}: ${key} can't be ${v}`);
    // The web opens more points than it has with its most (above), so that this one is held to the engine's.
    else if (key === 'voiceCount') need(Number.isInteger(v) && v >= p.min && v <= p.max, `${name}: it can't have ${v} points`);
    else if (key === 'voiceMappings') need(v.length === 16 && v.every(m => Object.keys(m).length === 9 && Object.entries(m).every(([part, t]) => params.some(p => p.key === `voiceMappings.${part}`) && listed('TRAIT_NAMES').includes(t))), `${name}: the engine doesn't know what its voices follow`);
    else need(fields[key] && JSON.stringify(fields[key](v)) === JSON.stringify(v), `${name}: the saved format reads another ${key} than ${JSON.stringify(v)}`);
  }
}
// The scan paths: the web's as they are now, and the app's own beside them.
need(fs.readFileSync(SCAN_FILE, 'utf8') === scanFile(), 'the native scan paths are not today\'s: run node scripts/native/resources.mjs patches');
const webPaths = JSON.parse(fs.readFileSync(SCAN_FILE)), ownPaths = JSON.parse(fs.readFileSync(path.join(path.dirname(SCAN_FILE), 'app-scan-paths.json'))), kinds = new Set(webPaths.map(p => p.kind));
for (const p of ownPaths) need(Object.keys(p).join() === 'name,about,kind,x,y' && Object.values(p).every(v => typeof v === 'string' && v) && kinds.has(p.kind), `the scan path ${p.name} lacks a part or has a kind of its own`);
for (const part of ['name', 'x']) { const all = [...webPaths, ...ownPaths].map(p => part === 'x' ? `${p.x} | ${p.y}` : p.name); need(new Set(all).size === all.length || part === 'x' && new Set(all.slice(webPaths.length)).size === ownPaths.length, `two scan paths have the same ${part === 'x' ? 'formulas' : 'name'}`); }
console.log(`paths       ${webPaths.length} from the web, ${ownPaths.length} that only the app has`);
console.log(`own         ${own.length} patches that only the app has, ${own.filter(p => p.showpiece).length} of them showpieces`);
console.log(`parameters  ${params.length}, choices in ${Object.keys(choices).length + 9}`);

const app = path.join(root, 'native/apple/App'), swift = fs.readdirSync(app).filter(f => f.endsWith('.swift')).map(f => fs.readFileSync(path.join(app, f), 'utf8')).join('\n');
const shown = new Set();
// The drone and its sequencer share the Rack's dials and the menu of waves, each with its own keys.
const racks = [...swift.matchAll(/\bRackVoices\(of: "(\w+)", rack: "(\w+)"/g)], sliders = [...swift.matchAll(/\bDial\((?:"[^"]+"|timbre), "([\w.]+)", (-?[\d.]+)\.\.\.([\d.]+)/g)];
need(racks.length === 2, `the app has ${racks.length} sections with the Rack's voices, not the drone's and the sequencer's`);
for (const [, part, min, max] of swift.matchAll(/\bDial\((?:"[^"]+"|timbre), "\\\(rack\)\.(\w+)", (-?[\d.]+)\.\.\.([\d.]+)/g)) for (const [, , rack] of racks) sliders.push([null, `${rack}.${part}`, min, max]);
for (const [, voices] of [...racks, ...swift.matchAll(/\bWaveMenu\("(\w+)"/g)]) { need(params.some(p => p.key === `${voices}.type`), `the app has a menu of waves for ${voices}, which the engine does not know`); shown.add(`${voices}.type`); }
for (const [, key, min, max] of sliders) {
  const p = params.find(p => p.key === key);
  need(p && +min >= p.min && +max <= p.max && +min < +max, `the app's slider for ${key} is none of the engine's, or runs past its range`);
  shown.add(key);
}
for (const [, key] of swift.matchAll(/(?:\b(?:Choice|Trait)\("[^"]+", |synth\.(?:toggle|choice|binding)\()"([\w.]+)"/g)) { need(params.some(p => p.key === key), `the app has a control for ${key}, which the engine does not know`); shown.add(key); }
for (const p of params) {
  if (/EffectSlots\(EffectSlot\.all\)/.test(swift) && /^(character|movement|diffusion|texture)(Effect|Params)$/.test(p.key)) shown.add(p.key);
  if (/EffectSlots\(EffectSlot\.drone\)/.test(swift) && /^drone(Character|Movement|Diffusion|Texture)(Effect|Params)$/.test(p.key)) shown.add(p.key);
  if (/EffectSlots\(EffectSlot\.sequencer\)/.test(swift) && /^seq(Character|Movement|Diffusion|Texture)(Effect|Params)$/.test(p.key)) shown.add(p.key);
}
if (/isOn: synth\.isDroneOn/.test(swift)) shown.add('isDroneEnabled');
if (/^ +Points\(\)$/m.test(swift)) shown.add('voiceCount');
need(shown.size > 20, 'the app\'s controls were not read');
// The LFO's depth has a slider for each of its targets, as far as the web's.
const depths = [...swift.matchAll(/\bDial\("Depth", "droneLfoAmount", 0\.\.\.([\d.]+)/g)].map(m => +m[1]), { LFO_RANGES } = load('audio/headroom.ts');
need(depths.join() === choices.droneLfoTarget.map(t => LFO_RANGES[t].max).join(), `the LFO's depth goes to ${depths} in the app, and to ${choices.droneLfoTarget.map(t => LFO_RANGES[t].max)} on the web`);
// Its waves and instruments are looked up by name: one that isn't there would do nothing.
const named = [...(/instruments = \[(.+)\]/.exec(swift)?.[1] ?? '').matchAll(/"(\w+)":/g), ...(/plain = \[([^\]]+)\]/.exec(swift)?.[1] ?? '').matchAll(/"(\w+)"/g)].map(m => m[1]);
named.push(...(/\band: \[([^\]]+)\]/.exec(swift)?.[1] ?? '').matchAll(/"(\w+)"/g).map(m => m[1])); // the sequencer's noise
need(named.length === 9 && named.every(w => choices['droneVoices.type'].includes(w)), `the drone's and the sequencer's waves in the app are ${named}`);
console.log(`controls    ${shown.size} of ${params.length} are on the app's screen; not yet: ${params.filter(p => !shown.has(p.key)).map(p => p.key).join(' ')}`);

const kept = JSON.parse(fs.readFileSync(path.join(root, 'scripts/fixtures/native-params.json')));
for (const [key, id] of Object.entries(kept)) need(params.find(p => p.key === key)?.id === id, `${key} was parameter ${id} and has moved: songs saved in a host would load wrong`);
for (const p of params) need(p.key in kept, `${p.key} is new: add it to scripts/fixtures/native-params.json as ${p.id}`);
if (fails.length) { console.error(`\nFAIL\n- ${fails.join('\n- ')}`); process.exit(1); }
console.log('\nOK: a patch means the same in both');
