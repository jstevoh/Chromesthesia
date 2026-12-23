// One-tap ways to turn a picture into sound, each with its source named (PLAN 14d, research
// S3, roadmap 1.30). Pure, so scripts/mapping-check.mjs can measure what each one plays.
import type { PitchMode } from '../lib/perceptual';
import type { HueWheel } from './wheels';

/** `height` is up from the bottom edge; `y`, the older one, is down from the top. */
export type ImageTrait = 'brightness' | 'hue' | 'saturation' | 'lightness' | 'x' | 'y' | 'height';
export type SoundParam = 'frequency' | 'amplitude' | 'cutoff' | 'q' | 'pan' | 'attack' | 'decay' | 'sustain' | 'release';
export type VoiceMapping = Record<SoundParam, ImageTrait>;

/** What a patch plays unless it says otherwise. */
export const CLASSIC_MAPPING: VoiceMapping = {
  frequency: 'hue', amplitude: 'brightness', cutoff: 'lightness', q: 'saturation', pan: 'x',
  attack: 'brightness', decay: 'saturation', sustain: 'lightness', release: 'hue',
};

/** The controls a mapping preset may move. */
export type MappingControls = {
  voiceMappings: VoiceMapping[]; pitchMode: PitchMode; hueWheel: HueWheel;
  baseFreq: number; freqRange: number; isScaleLocked: boolean;
  formulaX: string; formulaY: string; scanSpeed: number; isScanSpeedSynced: boolean;
  scanCenterX: number; scanCenterY: number; scanScale: number;
};

export type MappingId = 'natural' | 'score' | 'newton' | 'scriabin' | 'harbisson' | 'classic';
export type MappingPreset = {
  id: MappingId; name: string; says: string;
  source: { name: string; url: string } | null;
  mapping: VoiceMapping;
  pitchMode: PitchMode; hueWheel: HueWheel;
  /** Moved as well; everything it leaves out stays the patch's own. */
  also: Partial<Omit<MappingControls, 'voiceMappings' | 'pitchMode' | 'hueWheel'>>;
};

const byHeight: VoiceMapping = { ...CLASSIC_MAPPING, frequency: 'height' };

export const MAPPING_PRESETS: readonly MappingPreset[] = [
  {
    id: 'natural', name: 'Natural', mapping: byHeight, pitchMode: 'picture', hueWheel: 'even',
    says: 'Higher in the picture is a higher note, brighter is louder, and left and right are left and right. The pairings most people expect.',
    source: { name: 'Charles Spence, Crossmodal correspondences (2011)', url: 'https://doi.org/10.3758/s13414-010-0073-7' },
    also: { baseFreq: 110, freqRange: 880, isScaleLocked: true },
  },
  {
    id: 'score', name: 'Score', mapping: byHeight, pitchMode: 'picture', hueWheel: 'even',
    says: 'The picture is sheet music: a line of points sweeps it from left to right, height is the note and brightness is how loud.',
    source: { name: 'Peter Meijer, The vOICe (1992)', url: 'https://www.seeingwithsound.com/im2sound.htm' },
    // Four octaves; the app's Horizontal Scan, a sweep in about four seconds.
    also: {
      baseFreq: 110, freqRange: 1650, isScaleLocked: true, formulaX: '(t * 500) % w', formulaY: '(i / n) * h',
      scanSpeed: 0.25, isScanSpeedSynced: false, scanCenterX: 0.5, scanCenterY: 0.5, scanScale: 1,
    },
  },
  {
    id: 'newton', name: 'Newton', mapping: CLASSIC_MAPPING, pitchMode: 'octaves', hueWheel: 'newton',
    says: 'Seven colours, seven notes: red D, orange E, yellow F, green G, blue A, indigo B, violet C.',
    source: { name: 'Isaac Newton, Opticks (1704)', url: 'https://www.gutenberg.org/ebooks/33504' },
    also: { isScaleLocked: false },
  },
  {
    id: 'scriabin', name: 'Scriabin', mapping: CLASSIC_MAPPING, pitchMode: 'octaves', hueWheel: 'scriabin',
    says: 'The light organ of his Prometheus: neighbouring colours are fifths, from C red, G orange and D yellow round to F deep red.',
    source: { name: 'Alexander Scriabin, Prometheus (1910)', url: 'https://mtosmt.org/issues/mto.12.18.2/mto.12.18.2.gawboy_townsend.php' },
    also: { isScaleLocked: false },
  },
  {
    id: 'harbisson', name: 'Harbisson', mapping: CLASSIC_MAPPING, pitchMode: 'octaves', hueWheel: 'harbisson',
    says: 'Every degree of colour has its own pitch, 360 to the octave, starting from red on F. Most fall between the piano’s keys.',
    source: { name: 'Neil Harbisson, Sonochromatic scale', url: 'https://en.wikipedia.org/wiki/Sonochromatism' },
    also: { isScaleLocked: false },
  },
  {
    id: 'classic', name: 'Classic', mapping: CLASSIC_MAPPING, pitchMode: 'octaves', hueWheel: 'even',
    says: 'How most patches here are made: colour picks the note, with an octave spread evenly round the wheel, and brighter is louder.',
    source: null,
    also: {},
  },
];

/** What Reset gives. */
export const DEFAULT_MAPPING = MAPPING_PRESETS[0];

/** The preset the controls match, if any: only what says what the picture means counts. */
export const activeMapping = ({ voiceMappings, pitchMode, hueWheel, formulaX, formulaY }: Pick<MappingControls, 'voiceMappings' | 'pitchMode' | 'hueWheel' | 'formulaX' | 'formulaY'>) => {
  const fits = MAPPING_PRESETS.filter(p => p.pitchMode === pitchMode && p.hueWheel === hueWheel
    && voiceMappings.every(v => (Object.keys(p.mapping) as SoundParam[]).every(k => v[k] === p.mapping[k])));
  return fits.find(p => p.also.formulaX === formulaX && p.also.formulaY === formulaY) ?? fits.find(p => !p.also.formulaX);
};

/** What the last preset moved, and what those controls were before any preset. */
export type Borrowed = { set: Partial<MappingControls>; own: MappingControls };

/** The controls as they were before any preset, but for those moved by hand since. */
export function ownControls(now: MappingControls, borrowed: Borrowed | null): MappingControls {
  const own = { ...now };
  if (borrowed) for (const k of Object.keys(borrowed.set) as (keyof MappingControls)[]) {
    if (now[k] === borrowed.set[k]) Object.assign(own, { [k]: borrowed.own[k] });
  }
  return own;
}

/** The controls under a preset, from the patch's own rather than from the last preset's. */
export function applyMapping(now: MappingControls, borrowed: Borrowed | null, to: MappingPreset): { controls: MappingControls; borrowed: Borrowed } {
  const own = ownControls(now, borrowed);
  const set: Partial<MappingControls> = {
    ...to.also, voiceMappings: now.voiceMappings.map(() => ({ ...to.mapping })), pitchMode: to.pitchMode, hueWheel: to.hueWheel,
  };
  return { controls: { ...own, ...set }, borrowed: { set, own } };
}
