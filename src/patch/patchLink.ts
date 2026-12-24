import { FORMAT_VERSION, PATCH, type Patch } from './patchFormat';
import { readPatchObject, cleanName, type Opened } from './patchFile';

// A patch in a link (roadmap 1.33): `#patch=1.<letters>z`, everything after the #, which a
// browser never sends to the server. The letters are base64url of the deflated JSON
// [name, value, value, ...], the values in the order below: with the settings' names left
// out it is about 900 letters rather than 2,200, and chat apps cut a message at 2,000.
//
// The Apple app reads and writes the same links: scripts/native/resources.mjs gives it these lists.
// Loaded only when a link is made or opened. Links live for years, so ORDER and NESTED only ever grow at their ends, and a setting that
// goes away keeps its place. The z at the end shows the link arrived whole.

const ADSR = ['attack', 'decay', 'sustain', 'release'];
const DIALS = ['timbre', 'tone', 'decay', 'hold', 'body', 'drift', 'space', 'size', 'shimmer', 'echo', 'echoTime', 'echoFeedback', 'cables', 'rate'];
export const NESTED: Partial<Record<keyof Patch, readonly string[]>> = {
  adsr: ADSR,
  voiceMappings: ['frequency', 'amplitude', 'cutoff', 'q', 'pan', ...ADSR],
  rack: ['model', 'bed', 'timbre', 'tone', 'attack', 'decay', 'hold', 'body', 'drift', 'level', 'strum', 'space', 'size', 'shimmer', 'echo', 'echoTime', 'echoFeedback', 'cables', 'rate'],
  droneRack: DIALS, seqRack: DIALS,
  droneVoices: ['type', 'freq', 'volume', 'detune', 'pan', 'adsr'],
  droneSequencerVoices: ['name', 'type', 'steps', 'probability', 'duration', 'pitch', 'volume', 'adsr'],
};
export const ORDER = [
  'baseFreq', 'freqRange', 'freqMod', 'pitchMode', 'colourMode', 'isScaleLocked', 'glide', 'pitchModSemis', 'ampMod', 'cutoffMod',
  'qMod', 'scanSpeed', 'isScanSpeedSynced', 'voiceWaveShapes', 'formulaX', 'formulaY', 'scanCenterX', 'scanCenterY', 'scanScale',
  'scanPointSize', 'triggerThreshold', 'adsr', 'voiceMappings', 'enabledVoices', 'isSynthMatrixEnabled', 'synthMatrixVolume',
  'loudnessContour', 'autoLevel', 'mouseInfluence', 'rack', 'isSequencerEnabled', 'bpm', 'scaleName', 'rootNoteIndex',
  'quantizeAmount', 'sequenceLength', 'mutationAmount', 'isEvolving', 'characterEffect', 'movementEffect', 'diffusionEffect',
  'textureEffect', 'characterParams', 'movementParams', 'diffusionParams', 'textureParams', 'isDroneEnabled', 'droneMasterVolume',
  'droneFilterCutoff', 'droneFilterResonance', 'droneSpread', 'droneLfoFreq', 'droneLfoAmount', 'droneLfoTarget', 'droneSaturation',
  'droneReverbSend', 'droneSubAmount', 'droneVoices', 'isDroneEvolving', 'droneEvolutionAmount', 'droneCharacterEffect',
  'droneMovementEffect', 'droneDiffusionEffect', 'droneTextureEffect', 'droneCharacterParams', 'droneMovementParams',
  'droneDiffusionParams', 'droneTextureParams', 'isDroneSequencerEnabled', 'droneSequencerBpm', 'droneSequencerSwing',
  'droneSequencerLinkToMatrix', 'droneSequencerSyncToGlobal', 'droneSequencerVoices', 'droneSequencerMasterVolumes',
  'droneSequencerOverallVolume', 'isSequencerGenerative', 'sequencerMutationRate', 'seqCharacterEffect', 'seqMovementEffect',
  'seqDiffusionEffect', 'seqTextureEffect', 'seqCharacterParams', 'seqMovementParams', 'seqDiffusionParams', 'seqTextureParams',
  'masterReverbSend', 'masterCompression', 'masterSaturation', 'masterFilterCutoff', 'visualColorMode', 'visualPalette',
  'visualPaletteName', 'visualBackgroundFilter', 'isVisualsEvolving', 'visualsEvolutionAmount', 'isEvolutionLinked', 'scanPreset',
  'patchName', 'dronePatch', 'dronePreset', 'sequencerPreset', 'hueWheel', 'droneRack', 'seqRack',
  'voiceCount', 'fewVoicesOn', 'playOnChange', 'changeAmount',
] as const satisfies readonly (keyof Patch)[];
// A setting added to PATCH and not here fails the typecheck on this line: add it to ORDER's end.
const everySetting: [Exclude<keyof Patch, typeof ORDER[number]>] extends [never] ? true : Exclude<keyof Patch, typeof ORDER[number]> = true;
void everySetting;

const isGroup = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A group becomes its values in order, a list of groups a list of those. */
const pack = (v: any, names?: readonly string[]): unknown => {
  if (Array.isArray(v)) return v.map(x => pack(x, names));
  if (isGroup(v)) return names ? names.map(n => pack(v[n], n === 'adsr' ? ADSR : undefined)) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, pack(x)]));
  return typeof v === 'number' ? Number(v.toPrecision(6)) : v; // evolution leaves 17 digits
};
const named = (v: unknown, names: readonly string[]): unknown => !Array.isArray(v) ? v
  : Object.fromEntries(names.slice(0, v.length).map((n, i) => [n, n === 'adsr' ? named(v[i], ADSR) : v[i]]));
const unpack = (v: unknown, key: keyof Patch): unknown => {
  const names = NESTED[key];
  if (!names || !Array.isArray(v)) return v;
  return key === 'rack' || key === 'droneRack' || key === 'seqRack' ? named(v, names) : v.slice(0, 64).map(x => named(x, names));
};

const MARK = '#patch='; // useLinkedPatch.ts looks for it before loading this file
const MAX_LINK = 16_000, MAX_JSON = 64_000;

/** At most `most` bytes out: a few letters can unfold into gigabytes. */
async function through(bytes: Uint8Array<ArrayBuffer>, by: CompressionStream | DecompressionStream, most: number): Promise<Uint8Array<ArrayBuffer>> {
  const reader = new Blob([bytes]).stream().pipeThrough(by).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > most) { void reader.cancel(); throw new Error('too big'); }
    parts.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  return all;
}
const toLetters = (bytes: Uint8Array) => btoa(Array.from(bytes, b => String.fromCharCode(b)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromLetters = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

/** The link to `page` with this patch in it. */
export async function patchLink(name: string, patch: Patch, page: string): Promise<string> {
  const json = JSON.stringify([cleanName(name), ...ORDER.map(k => pack(patch[k], NESTED[k]))]);
  const packed = await through(new TextEncoder().encode(json), new CompressionStream('deflate-raw'), MAX_JSON);
  return `${page}${MARK}${FORMAT_VERSION}.${toLetters(packed)}z`;
}

/** What an address's # part holds. It may come from anyone: see readPatchObject. */
export async function readLink(hash: string): Promise<Opened> {
  const [, version, letters, end] = /^#patch=(\d{1,4})\.([\w-]*?)(z?)$/.exec(hash.slice(0, MAX_LINK)) ?? [];
  if (version && Number(version) !== FORMAT_VERSION) return { problem: 'That link was made by a different version of Chromesthesia. Reload the page to get the newest one, then open it again.' };
  if (!letters || !end) return { problem: 'That link is cut short or damaged. Ask for it again, or for the patch as a file.' };
  if (typeof DecompressionStream !== 'function') return { problem: 'This browser is too old to open a patch from a link. A patch file will work.' };
  try {
    const all: unknown = JSON.parse(new TextDecoder().decode(await through(fromLetters(letters), new DecompressionStream('deflate-raw'), MAX_JSON)));
    if (!Array.isArray(all)) throw new Error('not a patch');
    const [name, ...values] = all;
    // The Apple app sends null for what it has no setting for yet, which is not a mistake to report.
    const sent = ORDER.slice(0, values.length).map((k, i) => [k, unpack(values[i], k)] as const).filter(([k, v]) => v !== null || PATCH[k](null) === null);
    return readPatchObject({ app: 'chromesthesia', version: FORMAT_VERSION, name, data: Object.fromEntries(sent) });
  } catch { return { problem: 'That link is cut short or damaged. Ask for it again, or for the patch as a file.' }; }
}
