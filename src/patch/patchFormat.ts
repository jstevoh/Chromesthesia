import { CEILING_RANGE, type LfoTarget } from '../audio/headroom';
import { BACKGROUND_FILTERS } from '../lib/backgroundFilters';
import { SCALES, type ColourMode, type PitchMode } from '../lib/perceptual';
import { CHARACTER_EFFECTS, DIFFUSION_EFFECTS, MOVEMENT_EFFECTS, TEXTURE_EFFECTS, WAVE_TABLES, type EffectParams, type ImageTrait, type SoundParam, type WaveOption } from '../lib/choices';
import type { RackDials } from '../rack/bank';
import { CABLE_FROM, CABLE_TO, MAX_CABLES, type Cable } from '../rack/cables';
import { CHANGE_RANGE } from '../voices/onChange';
import { FEW_MAX, FEW_SAVED, MAX_VOICES } from '../voices/voices';
import { RACK_MODELS, type RackModel, type RackSettings } from '../rack/settings';
import { HUE_WHEELS } from '../mapping/wheels';

// The saved format (roadmap 1.27): a patch, which is the whole sound and look, and the
// device's own settings, which stay behind when a patch travels. Patch files (1.28) and
// links (1.33) use the same patch.
//
// Every field has a reader that takes whatever was stored and gives back a value the app can
// use, or undefined. A field that is missing or makes no sense is left out and the rest
// still loads, so an old, newer or damaged save can't break the app. Formulas are kept as
// text, which src/lib/formula.ts reads without running it as code.

type Reader<T> = (v: unknown) => T | undefined;
type Fields = Record<string, Reader<any>>;
type Values<F extends Fields> = { [K in keyof F]: Exclude<ReturnType<F[K]>, undefined> };

/** Numbers outside the range are brought to its nearest end. */
const num = (min: number, max: number): Reader<number> => v => typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : undefined;
const int = (min: number, max: number): Reader<number> => v => { const n = num(min, max)(v); return n === undefined ? n : Math.round(n); };
const unit = num(0, 1);
const flag: Reader<boolean> = v => typeof v === 'boolean' ? v : undefined;
const text = (max: number): Reader<string> => v => typeof v === 'string' && v.length <= max ? v : undefined;
const name: Reader<string | null> = v => v === null ? null : text(80)(v);
/** Presets that have another name now, by the one that patches, links and stars were saved under. */
export const RENAMED: Readonly<Record<string, string>> = { 'Colour Wheel': 'Color Wheel' };
const patchName: Reader<string | null> = v => { const n = name(v); return typeof n === 'string' && Object.hasOwn(RENAMED, n) ? RENAMED[n] : n; };
const oneOf = <T,>(all: readonly T[]): Reader<T> => v => all.find(a => a === v);
/** A list is taken whole or not at all. */
const list = <T,>(item: Reader<T>, min: number, max = min): Reader<T[]> => v => {
  if (!Array.isArray(v) || v.length < min || v.length > max) return undefined;
  const out = v.map(item);
  return out.some(o => o === undefined) ? undefined : out as T[];
};
/** So is a group of values. */
const group = <F extends Fields>(fields: F): Reader<Values<F>> => v => {
  if (typeof v !== 'object' || v === null) return undefined;
  const out = readFields(fields, v as Record<string, unknown>);
  return Object.keys(out).length === Object.keys(fields).length ? out as Values<F> : undefined;
};
const effectParams: Reader<EffectParams> = v => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return undefined;
  const all = Object.entries(v);
  return all.length <= 16 && all.every(([k, n]) => k.length <= 40 && unit(n) !== undefined)
    ? Object.fromEntries(all.map(([k, n]) => [k, unit(n)!])) : undefined;
};

export function readFields<F extends Fields>(fields: F, from: Record<string, unknown>): Partial<Values<F>> {
  const out: Partial<Values<F>> = {};
  for (const k of Object.keys(fields) as (keyof F & string)[]) {
    const v = Object.hasOwn(from, k) ? fields[k](from[k]) : undefined;
    if (v !== undefined) out[k] = v;
  }
  return out;
}

type Cabled = Pick<RackSettings, 'cables' | 'rate'>;
const VOICES = 16, STEPS = 16;
const wave = oneOf<WaveOption>(['sine', 'triangle', 'square', 'sawtooth', 'auto', ...Object.keys(WAVE_TABLES) as (keyof typeof WAVE_TABLES)[]]);
/** The drone's and the sequencer's voices can play a Rack instrument instead. */
const voiceWave: Reader<WaveOption | RackModel> = v => wave(v) ?? oneOf(RACK_MODELS)(v);
const adsr = group({ attack: num(0, 60), decay: num(0, 60), sustain: unit, release: num(0, 60) });
const trait = oneOf<ImageTrait>(['brightness', 'hue', 'saturation', 'lightness', 'x', 'y', 'height']);
const mapping = group({ frequency: trait, amplitude: trait, cutoff: trait, q: trait, pan: trait, attack: trait, decay: trait, sustain: trait, release: trait } satisfies Record<SoundParam, Reader<ImageTrait>>);
const character = oneOf(CHARACTER_EFFECTS.map(e => e.id));
const movement = oneOf(MOVEMENT_EFFECTS.map(e => e.id));
const diffusion = oneOf(DIFFUSION_EFFECTS.map(e => e.id));
const texture = oneOf(TEXTURE_EFFECTS.map(e => e.id));
/** The cables are read apart from the dials: older saves have none, and a bad one is left out alone. */
const cable = group({ from: oneOf(CABLE_FROM), to: oneOf(CABLE_TO), amount: num(-1, 1) } satisfies Record<keyof Cable, Reader<unknown>>);
const withCables = <T extends object>(dials: Reader<T>): Reader<T & Cabled> => v => {
  const out = dials(v), from = v as Record<string, unknown>;
  if (!out) return undefined;
  const cables = Array.isArray(from.cables) ? from.cables.slice(0, MAX_CABLES).map(cable).filter(c => c !== undefined) : [];
  const rate = unit(from.rate);
  return { ...out, ...(cables.length && { cables }), ...(rate !== undefined && { rate }) };
};
const rack: Reader<RackSettings | null> = v => v === null ? null : withCables(group({
  model: oneOf(RACK_MODELS), bed: oneOf<RackSettings['bed']>([...RACK_MODELS, 'none']),
  timbre: unit, tone: unit, attack: unit, decay: unit, hold: unit, body: unit, drift: unit, level: unit, strum: unit,
  space: unit, size: unit, shimmer: unit, echo: unit, echoTime: num(0.03, 1.9), echoFeedback: unit,
} satisfies Record<Exclude<keyof RackSettings, keyof Cabled>, Reader<unknown>>))(v);
const rackDials: Reader<RackDials> = withCables(group({
  timbre: unit, tone: unit, decay: unit, hold: unit, body: unit, drift: unit,
  space: unit, size: unit, shimmer: unit, echo: unit, echoTime: num(0.03, 1.9), echoFeedback: unit,
} satisfies Record<Exclude<keyof RackDials, keyof Cabled>, Reader<number>>));
const colour: Reader<string> = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : undefined;

/** The sound and the look. The ranges hold every slider and every shipped patch. */
export const PATCH = {
  // Scanner
  baseFreq: num(1, 20000), freqRange: num(0, 20000), freqMod: num(0, 20000),
  pitchMode: oneOf<PitchMode>(['octaves', 'linear', 'picture']), hueWheel: oneOf(HUE_WHEELS), colourMode: oneOf<ColourMode>(['oklab', 'hsl']),
  isScaleLocked: flag, glide: num(0.001, 10), pitchModSemis: num(0, 60),
  ampMod: num(0, 5), cutoffMod: num(0, 20000), qMod: num(0, 50),
  scanSpeed: num(0, 10), isScanSpeedSynced: flag,
  voiceWaveShapes: list(wave, VOICES), formulaX: text(2000), formulaY: text(2000),
  scanCenterX: unit, scanCenterY: unit, scanScale: num(0.05, 5), scanPointSize: num(1, 30),
  triggerThreshold: unit, adsr: list(adsr, VOICES), voiceMappings: list(mapping, VOICES), enabledVoices: list(flag, VOICES),
  voiceCount: int(1, MAX_VOICES), fewVoicesOn: list(flag, FEW_SAVED, FEW_MAX), // the switches of fewer than 16 voices
  playOnChange: flag, changeAmount: num(CHANGE_RANGE.min, CHANGE_RANGE.max),
  isSynthMatrixEnabled: flag, synthMatrixVolume: unit, loudnessContour: unit, autoLevel: flag, mouseInfluence: unit,
  rack, // null plays the Classic oscillators
  // Its scale and steps
  isSequencerEnabled: flag, bpm: num(20, 300), scaleName: oneOf(Object.keys(SCALES) as (keyof typeof SCALES)[]),
  rootNoteIndex: int(0, 11), quantizeAmount: unit, sequenceLength: int(1, 256), mutationAmount: unit, isEvolving: flag,
  characterEffect: character, movementEffect: movement, diffusionEffect: diffusion, textureEffect: texture,
  characterParams: effectParams, movementParams: effectParams, diffusionParams: effectParams, textureParams: effectParams,
  // Drone
  isDroneEnabled: flag, droneMasterVolume: unit, droneFilterCutoff: num(20, 20000), droneFilterResonance: num(0, 50),
  droneSpread: unit, droneLfoFreq: num(0, 20), droneLfoAmount: num(0, 2000),
  droneLfoTarget: oneOf<LfoTarget>(['cutoff', 'pan', 'volume', 'spread', 'resonance']),
  droneSaturation: unit, droneReverbSend: unit, droneSubAmount: unit,
  droneVoices: list(group({ type: voiceWave, freq: num(1, 20000), volume: unit, detune: num(-1200, 1200), pan: num(-1, 1), adsr }), 1, 8),
  droneRack: rackDials, // for the voices that play a Rack instrument
  isDroneEvolving: flag, droneEvolutionAmount: unit,
  droneCharacterEffect: character, droneMovementEffect: movement, droneDiffusionEffect: diffusion, droneTextureEffect: texture,
  droneCharacterParams: effectParams, droneMovementParams: effectParams, droneDiffusionParams: effectParams, droneTextureParams: effectParams,
  // Sequencer
  isDroneSequencerEnabled: flag, droneSequencerBpm: num(20, 300), droneSequencerSwing: unit,
  droneSequencerLinkToMatrix: flag, droneSequencerSyncToGlobal: flag,
  droneSequencerVoices: list(group({
    name: text(80), type: voiceWave, steps: list(flag, STEPS), probability: list(unit, STEPS), duration: list(num(0, 16), STEPS),
    pitch: list(num(0, 127), STEPS), volume: list(unit, STEPS), adsr,
  }), 4),
  droneSequencerMasterVolumes: list(unit, 4), droneSequencerOverallVolume: unit,
  seqRack: rackDials,
  isSequencerGenerative: flag, sequencerMutationRate: unit,
  seqCharacterEffect: character, seqMovementEffect: movement, seqDiffusionEffect: diffusion, seqTextureEffect: texture,
  seqCharacterParams: effectParams, seqMovementParams: effectParams, seqDiffusionParams: effectParams, seqTextureParams: effectParams,
  // Master bus
  masterReverbSend: unit, masterCompression: unit, masterSaturation: unit, masterFilterCutoff: unit,
  // Look
  visualColorMode: oneOf<'preset' | 'auto'>(['preset', 'auto']), visualPalette: list(colour, 1, 8), visualPaletteName: text(80),
  visualBackgroundFilter: oneOf(BACKGROUND_FILTERS.map(f => f.id)), isVisualsEvolving: flag, visualsEvolutionAmount: unit, isEvolutionLinked: flag,
  // What the menus show as chosen
  scanPreset: name, patchName, dronePatch: name, dronePreset: name, sequencerPreset: name,
};
export type Patch = Values<typeof PATCH>;

/** Settings of the device, not of a patch. Mute is left out: a silent start looks broken. */
export const SETTINGS = {
  volume: unit, limiterCeiling: num(CEILING_RANGE.min, CEILING_RANGE.max), isVisualsEnabled: flag,
  recordingMode: oneOf<'audio' | 'video' | 'both'>(['audio', 'video', 'both']), audioFormat: text(20), videoFormat: text(20),
  recordingQuality: oneOf<'studio' | 'high' | 'medium' | 'low'>(['studio', 'high', 'medium', 'low']),
  recordingResolution: oneOf<'720p' | '1080p' | '1440p' | '4k' | '1080v' | '1440v'>(['720p', '1080p', '1440p', '4k', '1080v', '1440v']),
  recordingCapture: oneOf<'visualization' | 'full'>(['visualization', 'full']),
};
export type Settings = Values<typeof SETTINGS>;

/** Raise it only for a change that readers of the old number would get wrong. */
export const FORMAT_VERSION = 1;

export const toSaved = (data: object): string => JSON.stringify({ app: 'chromesthesia', version: FORMAT_VERSION, data });

/** What a saved text holds that this build can use, or null if it is not one of ours. */
export function readSaved<F extends Fields>(fields: F, saved: string | null): Partial<Values<F>> | null {
  if (!saved) return null;
  try {
    const s = JSON.parse(saved);
    if (s?.app !== 'chromesthesia' || s.version !== FORMAT_VERSION || typeof s.data !== 'object' || s.data === null) return null;
    const out = readFields(fields, s.data);
    return Object.keys(out).length ? out : null;
  } catch { return null; }
}

/** Hands each value that was saved to its setter. */
export function applyFields<T extends object>(saved: Partial<T>, set: { [K in keyof T]: (v: T[K]) => void }) {
  for (const k of Object.keys(saved) as (keyof T)[]) set[k](saved[k] as T[keyof T]);
}
