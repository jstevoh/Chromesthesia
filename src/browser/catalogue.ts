// Everything the preset browser lists (PLAN 32, roadmap 1.29), read off the preset lists, so
// a preset added there is in the browser with nothing to do here.
import { DRONES, DRONE_PATCHES, PATCHES, SEQUENCES, type VoiceWave } from '../presets';
import { RACK_MODELS, type RackModel, type RackSettings } from '../rack/settings';

export type Kind = 'patch' | 'drone' | 'scene' | 'sequence';
export type Tab = 'all' | Kind | 'yours';

export interface Entry {
  /** Kept in the player's favourites: never change how it is made. */
  id: string;
  kind: Kind;
  /** Its place in the kind's own list. */
  index: number;
  name: string;
  description: string;
  /** The heading it stands under. */
  group: string;
  /** The Rack instruments it plays, if any. */
  plays: string;
}

const INSTRUMENT: Record<RackModel, string> = { fold: 'Fold', ladder: 'Ladder', string: 'String', bell: 'Bell' };
const instruments = (types: readonly VoiceWave[]) => RACK_MODELS.filter(m => types.includes(m)).map(m => INSTRUMENT[m]).join(', ');
export const idOf = (kind: Kind | 'yours', name: string) => `${kind}:${name}`;

type Listed = { name: string; description: string };
const list = <T extends Listed>(kind: Kind, from: readonly T[], place: (p: NoInfer<T>) => { group: string; plays: string }): Entry[] =>
  from.map((p, index) => ({ id: idOf(kind, p.name), kind, index, name: p.name, description: p.description, ...place(p) }));

const patches = list('patch', PATCHES, p => {
  const rack = (p.settings as { rack?: RackSettings }).rack;
  if (!rack) return { group: p.settings.isSequencerEnabled ? 'Classic patches, in steps' : 'Classic patches, free-flowing', plays: '' };
  return {
    group: `Rack patches, ${INSTRUMENT[rack.model]}`,
    plays: instruments(rack.bed === 'none' ? [rack.model] : [rack.model, rack.bed]),
  };
});
const byVoices = (what: string) => (p: Listed & { voices: { type: VoiceWave }[] }) => {
  const plays = instruments(p.voices.map(v => v.type));
  return { group: `${plays ? 'Rack' : 'Classic'} ${what}`, plays };
};

const ORDER = [
  ...RACK_MODELS.map(m => `Rack patches, ${INSTRUMENT[m]}`), 'Classic patches, free-flowing', 'Classic patches, in steps',
  'Rack drones', 'Classic drones', 'Scenes', 'Rack sequences', 'Classic sequences',
];

export const CATALOGUE: readonly Entry[] = [
  ...patches,
  ...list('drone', DRONES, byVoices('drones')),
  ...list('scene', DRONE_PATCHES, () => ({ group: 'Scenes', plays: '' })),
  ...list('sequence', SEQUENCES, byVoices('sequences')),
].sort((a, b) => ORDER.indexOf(a.group) - ORDER.indexOf(b.group));

/** Every word typed, somewhere in the name, description, heading or instruments. */
export function matches(e: Pick<Entry, 'name'> & Partial<Entry>, query: string): boolean {
  const text = `${e.name} ${e.description ?? ''} ${e.group ?? ''} ${e.plays ?? ''}`.toLowerCase();
  return query.toLowerCase().split(/\s+/).every(word => text.includes(word));
}
