// Makes what the native apps ship from the web app's own source: the patches in the saved
// format, the demo pictures and videos and the icon. Run after a patch or a demo picture changes:
//   node scripts/native/resources.mjs            all of it
//   node scripts/native/resources.mjs patches    the patches, drones, sequences, their format, the effects' menus, the look, the legend, the videos and what MIDI moves, no browser
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, esbuild, load, root } from '../patch-app.mjs';
import { PATCHES, savedPatch, SLIDERS, trimOf } from './engine.mjs';

const apple = path.join(root, 'native/apple');
export const PATCH_FILE = path.join(apple, 'ChromaKit/Sources/ChromaKit/Resources/patches.json');
export const DRONE_FILE = path.join(apple, 'ChromaKit/Sources/ChromaKit/Resources/drones.json');
export const SEQUENCE_FILE = path.join(apple, 'ChromaKit/Sources/ChromaKit/Resources/sequences.json');

/** Every shipped patch, First Light in front, as the file holds them: one to a line. `trim` is
 *  the dB that bring it to the level of the others; a patch saved from it finds them by its `patchName`. */
export function patchFile() {
  const { PATCH, readFields } = load('patch/patchFormat.ts');
  const all = [...PATCHES].sort((a, b) => (b.name === 'First Light') - (a.name === 'First Light')).map((p) => {
    const given = { ...savedPatch(p), patchName: p.name }, data = readFields(PATCH, given);
    const lost = Object.keys(given).filter(k => !(k in data) && given[k] !== undefined);
    if (lost.length) throw new Error(`${p.name}: the saved format can't hold ${lost}`);
    return JSON.stringify({ name: p.name, description: p.description, ...(trimOf(p.name) && { trim: trimOf(p.name) }), data });
  });
  return `[\n${all.join(',\n')}\n]\n`;
}

/** The demo videos: [the web's file, the apps' copy of it]. */
export const FILMS = fs.readdirSync(path.join(root, 'src/demos/clips')).map(f => [path.join(root, 'src/demos/clips', f), path.join(apple, 'App/Videos', f)]);
function films() {
  fs.mkdirSync(path.join(apple, 'App/Videos'), { recursive: true });
  for (const [from, to] of FILMS) fs.copyFileSync(from, to);
}

/**
 * Every drone the web's list and its scenes offer, one to a line: the saved format's fields
 * that it sets, and its trim in dB. A preset leaves the volume, subs and reverb as they are.
 * In front is the one the web starts with, before any is chosen.
 */
export function droneFile() {
  const { PATCH, readFields } = load('patch/patchFormat.ts'), { DRONES, DRONE_PATCHES } = load('presets/index.ts'), { AFTER_RESET, DRONE_TRIM } = load('audio/levels.ts');
  const line = (kind, { name, description }, given) => {
    const data = readFields(PATCH, given), lost = Object.keys(given).filter(k => !(k in data) && given[k] !== undefined);
    if (lost.length) throw new Error(`${name}: the saved format can't hold ${lost}`);
    if (!(name in DRONE_TRIM)) throw new Error(`${name} has no trim in levels.ts`);
    return JSON.stringify({ name, description, kind, trim: DRONE_TRIM[name], data });
  };
  const all = [
    line('start', { name: AFTER_RESET, description: '' }, { droneVoices: load('audio/droneDefaults.ts').defaultDroneVoices(), droneSequencerVoices: load('audio/droneDefaults.ts').defaultSequencerVoices() }),
    ...DRONES.map(p => line('preset', p, {
      droneFilterCutoff: p.cutoff, droneFilterResonance: p.resonance, droneSpread: p.spread, droneVoices: p.voices, droneSaturation: p.saturation, droneRack: p.rack,
      ...(p.lfo && { droneLfoFreq: p.lfo.freq, droneLfoAmount: p.lfo.amount, droneLfoTarget: p.lfo.target }),
    })),
    ...DRONE_PATCHES.map(p => line('scene', p, p.settings)),
  ];
  return `[\n${all.join(',\n')}\n]\n`;
}

export const FORMAT_FILE = path.join(apple, 'ChromaKit/Sources/ChromaKit/Resources/patch-format.json');
/** What the app must know of patch files and links: the settings in a link's order, the names
 *  inside a group, which settings are switches, which may be null, the path of a patch that has none, the trim of one made from no shipped patch, and the shipped ones that were called something else. */
export function formatFile() {
  const { PATCH, FORMAT_VERSION, RENAMED } = load('patch/patchFormat.ts'), { ORDER, NESTED } = load('patch/patchLink.ts'), { SCAN_PRESETS } = load('presets/index.ts');
  const page = /rel="canonical" href="([^"]+)"/.exec(fs.readFileSync(path.join(root, 'index.html'), 'utf8'))[1];
  const isSwitch = (k) => PATCH[k](true) === true || [4, 8, 16].some(n => PATCH[k](new Array(n).fill(true))?.[0] === true);
  // Those inside the sequencer's voices, as its sequences have them.
  const inVoice = Object.entries(JSON.parse(sequenceFile())[0].data.droneSequencerVoices[0]).filter(([, v]) => v?.[0] === true || v?.[0] === false).map(([k]) => `droneSequencerVoices.${k}`);
  return `${JSON.stringify({
    version: FORMAT_VERSION, page, order: ORDER, nested: NESTED, switches: [...ORDER.filter(isSwitch), ...inVoice], nullable: ORDER.filter(k => PATCH[k](null) === null),
    start: { formulaX: SCAN_PRESETS[0].formulaX, formulaY: SCAN_PRESETS[0].formulaY }, plainTrim: trimOf(load('audio/levels.ts').AFTER_RESET), renamed: RENAMED,
  }, null, 1)}\n`;
}

/** Every sequence the web's list offers, one to a line: its tempo, voices and Rack dials. */
export function sequenceFile() {
  const { PATCH, readFields } = load('patch/patchFormat.ts'), random = Math.random;
  // Techno Pulse draws its bass line at random each time the web app opens. Here it has one, the same in every build.
  let seed = 1;
  Math.random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  let all;
  try { all = load('presets/index.ts').SEQUENCES; } finally { Math.random = random; }
  const lines = all.map(({ name, description, bpm, voices, rack }) => {
    const usual = { probability: new Array(16).fill(1), duration: new Array(16).fill(0.5) };
    const given = { droneSequencerBpm: bpm, droneSequencerVoices: voices.map(v => ({ ...usual, ...v })), ...(rack && { seqRack: rack }) };
    const data = readFields(PATCH, given), lost = Object.keys(given).filter(k => !(k in data));
    if (lost.length) throw new Error(`${name}: the saved format can't hold ${lost}`);
    return JSON.stringify({ name, description, data });
  });
  return `[\n${lines.join(',\n')}\n]\n`;
}

export const EFFECTS_FILE = path.join(apple, 'ChromaKit/Sources/ChromaKit/Resources/effects.json');
/** The menus of the effects in the web's words, an effect to a line: the four slots, their
 *  effects and the names of each one's sliders, all in the engine's order. */
export function effectsFile() {
  const choices = load('lib/choices.ts');
  const slots = ['character', 'movement', 'diffusion', 'texture'].map((id) => {
    const effects = choices[`${id.toUpperCase()}_EFFECTS`].map(e => `  ${JSON.stringify({ id: e.id, name: e.name, about: e.desc, sliders: SLIDERS[e.id].map(s => s.label) })}`);
    return ` {"id":"${id}","name":"${id[0].toUpperCase()}${id.slice(1)}","effects":[\n${effects.join(',\n')}\n ]}`;
  });
  return `[\n${slots.join(',\n')}\n]\n`;
}

/** The steps of a CSS filter, always in the order in which SwiftUI and the apps' films take them.
 *  The web shows a plain picture at 0.7 of its light and the apps as it is: light is counted from
 *  there, and goes no higher than the picture's own. A little sepia is less colour and a warm tint. */
function filterNumbers(css) {
  const PLAIN = 0.7, order = ['hue-rotate', 'contrast', 'brightness', 'saturate', 'sepia'], round = (n) => Math.round(n * 1000) / 1000;
  const out = { hue: 0, contrast: 1, light: 1, saturation: 1, tint: [1, 1, 1], blur: 0 };
  let last = -1;
  for (const [, how, text] of css.matchAll(/([\w-]+)\(([\d.]+)(?:deg|px)?\)/g)) {
    const by = +text;
    if (how === 'blur') { out.blur = by; continue; }
    if (how === 'brightness') { out.light = round(Math.min(1, by / PLAIN)); if (out.light === 1) continue; }
    const at = order.indexOf(how);
    if (at <= last) throw new Error(`the apps can't take the steps of "${css}" in that order`);
    last = at;
    if (how === 'hue-rotate') out.hue = by;
    if (how === 'contrast') out.contrast = by;
    if (how === 'saturate') out.saturation = by;
    if (how === 'sepia') {
      const grey = [1.351, 1.203, 0.937].map(full => 1 - by + by * full); // what CSS makes of white
      out.saturation = round(out.saturation * (1 - by));
      out.tint = grey.map(v => round(v / Math.max(...grey)));
    }
  }
  return out;
}

export const LOOK_FILE = path.join(apple, 'ChromaKit/Sources/ChromaKit/Resources/look.json');
/** What the apps' Look screen offers, in the web's words: the palettes, the palette of each demo
 *  picture and video by its name, and the filters. */
export function lookFile() {
  const { VISUAL_PALETTES, START_PALETTE } = load('lib/palettes.ts'), { BACKGROUND_FILTERS } = load('lib/backgroundFilters.ts');
  const filters = BACKGROUND_FILTERS.map(({ id, label, css }) => ({ id, name: label, ...filterNumbers(css) }));
  const lines = (all) => all.map(one => `  ${JSON.stringify(one)}`).join(',\n');
  // Out of the source, because demos.ts brings the videos with it.
  const { FIRST_LIGHT_PALETTE } = load('firstRun/firstLight.ts');
  const demos = [...fs.readFileSync(path.join(root, 'src/demos/demos.ts'), 'utf8').matchAll(/\{ id: '\w+', name: '([^']+)'.*?palette: (FIRST_LIGHT_PALETTE|\[[^\]]+\])/g)]
    .map(([, name, colours]) => ({ name, colours: colours === 'FIRST_LIGHT_PALETTE' ? FIRST_LIGHT_PALETTE : JSON.parse(colours.replaceAll("'", '"')) }));
  if (demos.length !== 8) throw new Error(`${demos.length} demos were read, not 8`);
  return `{\n "start": ${JSON.stringify(START_PALETTE)},\n "palettes": [\n${lines(VISUAL_PALETTES.map(({ name, colors }) => ({ name, colours: colors })))}\n ],\n "demos": [\n${lines(demos)}\n ],\n "filters": [\n${lines(filters)}\n ]\n}\n`;
}

export const LEGEND_FILE = path.join(apple, 'ChromaKit/Sources/ChromaKit/Resources/legend.json');
/** What the apps' legend says, the scales' steps and the colours of the wheels, out of the web's own code. */
export function legendFile() {
  const { SCALES } = load('lib/perceptual.ts'), { HIGHER, LOUDER, WHOSE, STILL } = load('legend/noteLegend.ts'), { NEWTON, SCRIABIN, HARBISSON_RED } = load('mapping/wheels.ts');
  const lines = Object.entries({ scales: SCALES, higher: HIGHER, louder: LOUDER, wheels: WHOSE, still: STILL, newton: NEWTON, scriabin: SCRIABIN, harbissonRed: HARBISSON_RED });
  return `{\n${lines.map(([key, value]) => ` ${JSON.stringify(key)}: ${JSON.stringify(value)}`).join(',\n')}\n}\n`;
}

export const SCAN_FILE = path.join(apple, 'ChromaKit/Sources/ChromaKit/Resources/scan-paths.json');
/** What each of the web's scan patterns is under in the app, where they are chosen by a picture. */
const SCAN_KINDS = {
  'Lines': ['Horizontal Scan', 'Vertical Scan', 'Zig-Zag Pulse', 'Neon Rain', 'Digital Rain', 'Diagonal Scan', 'Cross Scan'],
  'Loops': ['Circular Orbit', 'Lissajous Curve', 'Infinity Loop', 'Solar Flare', 'Double Lissajous', 'Heart Shape', 'Butterfly Curve', 'Orbital Dance'],
  'Spirals and bursts': ['Expanding Spiral', 'Vortex Ripple', 'Radial Burst', 'Circular Pulse', 'Spiral Galaxy', 'Circular Ripple', 'Square Spiral'],
  'Waves': ['Wave Interference', 'DNA Helix', 'Tidal Wave', 'Sine Wave Cascade', 'Vertical Wave', 'Horizontal Wave'],
  'Grids and stars': ['Diamond Grid', 'Star Constellation', 'Geometric Web', 'Square Wave Grid', 'Star Field', 'Grid Morph', 'Diamond Pulse'],
  'Wandering': ['Chaotic Pendulum', 'Quantum Swarm', 'Fractal Pulse', 'Random Walk', 'Quantum Tunneling'],
};
/** Three of the web's are drawn in pixels, for a picture larger than the app's 320 by 180: half the heart and a third
 *  of the walk were outside it. The same shapes, measured by the picture. */
const HEART = 't + i/n * Math.PI * 2', WING = '(t + i*0.1)';
const FITTED = {
  'Heart Shape': { x: `w/2 + Math.pow(Math.sin(${HEART}), 3) * h*0.44`, y: `h*0.46 - (13 * Math.cos(${HEART}) - 5 * Math.cos(2*(${HEART})) - 2 * Math.cos(3*(${HEART})) - Math.cos(4*(${HEART}))) * h*0.028` },
  'Butterfly Curve': Object.fromEntries([['x', `w/2 + Math.sin`], ['y', `h*0.55 - Math.cos`]].map(([axis, start]) => [axis, `${start}${WING} * (Math.exp(Math.cos${WING}) - 2 * Math.cos(4 * ${WING}) - Math.pow(Math.sin(${WING} / 12), 5)) * h*0.15`])),
  'Random Walk': { x: 'w/2 + Math.sin(t * 10 + i) * w*0.15 + Math.cos(t * 3.7) * w*0.31', y: 'h/2 + Math.cos(t * 11 + i) * h*0.15 + Math.sin(t * 4.2) * h*0.31' },
};
/** The web's scan patterns. The app's own are in app-scan-paths.json, written by hand. */
export function scanFile() {
  const { SCAN_PRESETS } = load('presets/scanPatterns.ts'), left = new Set(Object.values(SCAN_KINDS).flat());
  const lines = SCAN_PRESETS.map(({ name, description, formulaX, formulaY }) => {
    const kind = Object.keys(SCAN_KINDS).find(k => SCAN_KINDS[k].includes(name));
    if (!kind) throw new Error(`the scan pattern "${name}" has no kind: add it to SCAN_KINDS`);
    left.delete(name);
    return `  ${JSON.stringify({ name, about: description, kind, ...(FITTED[name] ?? { x: formulaX, y: formulaY }) })}`;
  });
  if (left.size) throw new Error(`no scan pattern is called ${[...left].join(', ')}: change SCAN_KINDS`);
  return `[\n${lines.join(',\n')}\n]\n`;
}

export const NOTICES_FILE = path.join(apple, 'ChromaKit/Sources/ChromaKit/Resources/third-party.txt');
/** The licences of other people's work, which the apps must show: THIRD-PARTY.md from its first
 *  heading on, as plain text whose paragraphs the screen may break as it likes. */
export function noticesFile() {
  const text = fs.readFileSync(path.join(root, 'native/THIRD-PARTY.md'), 'utf8');
  return text.slice(text.indexOf('\n## ') + 1).trim().split(/\n\s*\n/).map(one => one.replace(/^## /, '').replaceAll('`', '').replace(/\n(?!\d\. )\s*/g, ' ')).join('\n\n') + '\n';
}

export const MIDI_FILE = path.join(apple, 'ChromaKit/Sources/ChromaKit/Resources/midi.json');
/** The engine's number behind each control of src/midi/targets.ts. The effects' are the first two sliders of a slot. */
const MIDI_NUMBERS = { synthVolume: 'synthMatrixVolume', droneVolume: 'droneMasterVolume', seqVolume: 'droneSequencerOverallVolume', reverb: 'masterReverbSend', compression: 'masterCompression', saturation: 'masterSaturation', filter: 'masterFilterCutoff' };
/** What a MIDI knob can move, a control to a line, and the scales a chord can choose, both in the web's order. */
export function midiFile() {
  const { TARGETS, DEFAULT_BINDINGS } = load('midi/targets.ts'), { SCALES } = load('lib/perceptual.ts'), { PATCH, SETTINGS } = load('patch/patchFormat.ts');
  const targets = Object.entries(TARGETS).map(([id, { label, min, max, step, log = false }]) => {
    const slot = /^(character|movement|diffusion|texture)([12])$/.exec(id), key = slot ? `${slot[1]}Params` : MIDI_NUMBERS[id] ?? id;
    if (!(key in PATCH) && !(key in SETTINGS)) throw new Error(`the MIDI control ${id} has no setting ${key}`);
    return `  ${JSON.stringify({ id, name: label, key, nth: slot ? slot[2] - 1 : 0, min, max, step, log, usual: DEFAULT_BINDINGS[id]?.cc })}`;
  });
  return `{\n "targets":[\n${targets.join(',\n')}\n ],\n "scales":[\n${Object.entries(SCALES).map(([name, notes]) => `  ${JSON.stringify({ name, notes })}`).join(',\n')}\n ]\n}\n`;
}

async function pictures() {
  const code = (await esbuild.build({ stdin: { contents: "export * from './demos/pictures'; export * from './firstRun/demoPicture';", resolveDir: path.join(root, 'src'), loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'M' })).outputFiles[0].text;
  const b = await chromium.launch(), pg = await b.newPage();
  await pg.setContent('<!doctype html><body style="margin:0">');
  await pg.addScriptTag({ content: code });
  const scenes = { lake: 'paintLake', 'rose-window': 'roseWindow', 'night-city': 'nightCity', meadow: 'wildflowers', aurora: 'aurora' };
  for (const [name, paint] of Object.entries(scenes)) for (const [shape, aspect] of [['wide', 16 / 10], ['tall', 9 / 19.5]]) {
    const url = await pg.evaluate(([paint, aspect]) => window.M.drawPicture(window.M[paint], aspect), [paint, aspect]);
    fs.writeFileSync(path.join(apple, `App/Pictures/${name}-${shape}.jpg`), Buffer.from(url.split(',')[1], 'base64'));
  }
  // Apple rounds the corners itself and takes no see-through icon.
  await pg.setViewportSize({ width: 1024, height: 1024 });
  const svg = fs.readFileSync(path.join(root, 'public/icon.svg'), 'utf8').replace('width="512" height="512"', 'width="820" height="820"');
  await pg.setContent(`<!doctype html><body style="margin:0;height:100vh;display:grid;place-items:center;background:radial-gradient(circle at 50% 35%, #26262c, #0a0a0b 75%)">${svg}`);
  const icons = path.join(apple, 'App/Assets.xcassets/AppIcon.appiconset');
  await pg.screenshot({ path: path.join(icons, 'icon-1024.png') });
  // The Mac draws an icon as it is given, so its corners and margin are part of the picture.
  const face = `data:image/png;base64,${fs.readFileSync(path.join(icons, 'icon-1024.png')).toString('base64')}`;
  for (const px of [16, 32, 64, 128, 256, 512, 1024]) {
    await pg.setViewportSize({ width: px, height: px });
    await pg.setContent(`<!doctype html><body style="margin:0"><img src="${face}" style="position:absolute;left:9.8vw;top:9.8vw;width:80.4vw;border-radius:18vw">`);
    await pg.waitForFunction(() => document.images[0].complete);
    await pg.screenshot({ path: path.join(icons, `mac-${px}.png`), omitBackground: true });
  }
  await b.close();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  fs.writeFileSync(PATCH_FILE, patchFile());
  films();
  fs.writeFileSync(DRONE_FILE, droneFile());
  fs.writeFileSync(FORMAT_FILE, formatFile());
  fs.writeFileSync(SEQUENCE_FILE, sequenceFile());
  fs.writeFileSync(EFFECTS_FILE, effectsFile());
  fs.writeFileSync(LOOK_FILE, lookFile());
  fs.writeFileSync(LEGEND_FILE, legendFile());
  fs.writeFileSync(SCAN_FILE, scanFile());
  fs.writeFileSync(NOTICES_FILE, noticesFile());
  fs.writeFileSync(MIDI_FILE, midiFile());
  if (process.argv[2] !== 'patches') await pictures();
}
