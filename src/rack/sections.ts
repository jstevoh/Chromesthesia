// Showcase drones and sequences for the Rack's voices (PLAN 27).
import type { RackDials } from './bank';
import type { RackModel } from './settings';

type Adsr = { attack: number, decay: number, sustain: number, release: number };
type DroneVoice = { type: RackModel, freq: number, volume: number, detune: number, pan: number, adsr: Adsr };

const held = (type: RackModel, freq: number, volume: number, pan: number, rise: number, detune = 0): DroneVoice =>
  ({ type, freq, volume, detune, pan, adsr: { attack: rise, decay: 1, sustain: 1, release: 3 } });

const drone = (name: string, description: string, cutoff: number, lfo: [freq: number, hz: number], spread: number, voices: DroneVoice[], rack: RackDials) =>
  ({ name, description, cutoff, resonance: 0.7, spread, saturation: 0, lfo: { freq: lfo[0], amount: lfo[1], target: 'cutoff' as const }, voices, rack });

export const RACK_DRONES = [
  drone('Slow Tide', 'Four low sines, folding and unfolding out of step.', 1500, [0.1, 1100], 0.03,
    [held('fold', 73.42, 0.45, -0.2, 1.5), held('fold', 110, 0.36, 0.5, 2.5), held('fold', 146.83, 0.3, -0.6, 3.5), held('fold', 220, 0.21, 0.3, 5)],
    { timbre: 0.62, tone: 0.55, decay: 0.7, hold: 1, body: 0.4, drift: 1, space: 0.5, size: 0.85, shimmer: 0.1, echo: 0.1, echoTime: 0.75, echoFeedback: 0.4 }),
  drone('Bowed Cathedral', 'Strings kept ringing by a soft bow, an octave of light in the stone.', 3000, [0.1, 1900], 0.03,
    [held('string', 98, 0.45, -0.3, 1.5), held('string', 146.83, 0.42, 0.4, 2.5), held('string', 246.94, 0.29, -0.7, 4), held('string', 369.99, 0.23, 0.7, 6)],
    { timbre: 0.15, tone: 0.5, decay: 0.85, hold: 1, body: 0.8, drift: 0.7, space: 0.65, size: 0.95, shimmer: 0.4, echo: 0, echoTime: 0.5, echoFeedback: 0.3 }),
  drone('Warm Voltage', 'Detuned saws through a ladder filter: one wide, patient chord.', 1300, [0.1, 900], 0.05,
    [held('ladder', 55, 0.7, 0, 1), held('ladder', 82.41, 0.5, -0.6, 2.5), held('ladder', 123.47, 0.4, 0.6, 4), held('ladder', 196, 0.3, -0.3, 6)],
    { timbre: 0.35, tone: 0.42, decay: 0.7, hold: 1, body: 0.6, drift: 0.9, space: 0.4, size: 0.7, shimmer: 0, echo: 0.12, echoTime: 0.6, echoFeedback: 0.4 }),
  drone('Singing Bowls', 'Struck once, then rubbed: metal that never quite stops.', 3600, [0.1, 2000], 0.02,
    [held('bell', 130.81, 0.45, -0.3, 0.1), held('bell', 196, 0.38, 0.4, 0.1), held('bell', 293.66, 0.29, -0.7, 0.1), held('bell', 440, 0.21, 0.7, 0.1)],
    { timbre: 0.45, tone: 0.45, decay: 1, hold: 1, body: 1, drift: 0.6, space: 0.55, size: 0.9, shimmer: 0.2, echo: 0, echoTime: 0.5, echoFeedback: 0.3 }),
  drone('Whole System', 'All four instruments at once, from a ladder bass up to bells.', 2600, [0.1, 1700], 0.03,
    [held('ladder', 61.74, 0.6, 0, 1), held('fold', 123.47, 0.5, -0.5, 2.5), held('string', 185, 0.55, 0.5, 3.5), held('bell', 493.88, 0.3, 0, 0.1)],
    { timbre: 0.4, tone: 0.5, decay: 0.85, hold: 1, body: 0.6, drift: 0.8, space: 0.55, size: 0.85, shimmer: 0.25, echo: 0.1, echoTime: 0.65, echoFeedback: 0.4 }),
  drone('Wandering Voltage', 'Random voltages fold, brighten and drown each note in its own time.', 2200, [0.1, 1200], 0.03,
    [held('fold', 65.41, 0.5, 0, 1), held('ladder', 98, 0.42, -0.6, 2.5), held('fold', 155.56, 0.34, 0.6, 3.5), held('string', 233.08, 0.4, -0.3, 5)],
    { timbre: 0.45, tone: 0.45, decay: 0.8, hold: 1, body: 0.5, drift: 0.8, space: 0.5, size: 0.9, shimmer: 0.15, echo: 0.15, echoTime: 0.7, echoFeedback: 0.45,
      cables: [{ from: 'slow', to: 'timbre', amount: 0.45 }, { from: 'slow', to: 'tone', amount: 0.3 }, { from: 'slow', to: 'body', amount: 0.4 }, { from: 'slow', to: 'shimmer', amount: 0.2 }], rate: 0.7 }),
];

/** A voice from a line of sixteen steps: a MIDI note, or "." to rest. `!` accents it, `?` leaves it to chance. */
const line = (name: string, type: RackModel, steps: string, volume: number, length: number, release: number) => {
  const cells = steps.trim().split(/\s+/), notes = cells.map(c => parseInt(c));
  const first = notes.find(n => !Number.isNaN(n)) ?? 60;
  let last = first;
  return {
    name, type, steps: notes.map(n => !Number.isNaN(n)),
    pitch: notes.map(n => (last = Number.isNaN(n) ? last : n)),
    volume: cells.map(c => Math.min(1, volume * (c.includes('!') ? 1.3 : 1))),
    probability: cells.map(c => c.includes('?') ? 0.55 : 1),
    duration: new Array<number>(16).fill(length),
    adsr: { attack: 0.01, decay: 0.1, sustain: 1, release },
  };
};

export const RACK_SEQUENCES: { name: string; description: string; bpm: number; voices: ReturnType<typeof line>[]; rack: RackDials }[] = [
  { name: 'West Coast', description: 'Folded plucks through low pass gates, over a slow bass.', bpm: 92, voices: [
    line('Ping', 'fold', '62! . 69 . 65 . . 72? . 69 . 67 . 65? 60 .', 0.39, 0.5, 1.2),
    line('Answer', 'fold', '. . . 77 . . 74? . . 81! . . 79? . . 72', 0.24, 0.5, 1.5),
    line('Bass', 'fold', '38! . . . . . . 45? 41 . . . . . 36 .', 0.56, 1, 1.5),
    line('Glint', 'bell', '. . . . . . . . . . . . 86 . . .', 0.21, 1, 2),
  ], rack: { timbre: 0.5, tone: 0.55, decay: 0.55, hold: 0, body: 0.35, drift: 0.4, space: 0.35, size: 0.6, shimmer: 0, echo: 0.3, echoTime: 0.489, echoFeedback: 0.5 } },
  { name: 'Night Drive', description: 'Rolling sixteenths through a biting ladder filter.', bpm: 116, voices: [
    line('Arp', 'ladder', '57! 57 69 57 60 57 72! 57 64 57 69 57 60 67? 64 60', 0.3, 0.6, 0.4),
    line('Bass', 'ladder', '33! . . 33 . . 33 . 33! . . 33 . 40 31 .', 0.42, 0.9, 0.5),
    line('Chime', 'bell', '. . 76 . . . . 81? . . . . 79 . . .', 0.21, 1, 2),
    line('High', 'ladder', '. . . . 81? . . . . . 84? . . . . 76?', 0.18, 0.5, 0.8),
  ], rack: { timbre: 0.6, tone: 0.5, decay: 0.4, hold: 0, body: 0.4, drift: 0.3, space: 0.25, size: 0.5, shimmer: 0, echo: 0.32, echoTime: 0.388, echoFeedback: 0.5 } },
  { name: 'Harp and Tide', description: 'Plucked strings climbing and falling over a held low note.', bpm: 76, voices: [
    line('Climb', 'string', '55! 59 62 66 69 . 74 . 71 69 66 . 62 . 59 .', 0.6, 1, 2),
    line('Echo', 'string', '. . 78 . . . . 81? . . . 78 . . 83? .', 0.45, 1, 2),
    line('Low', 'string', '43! . . . . . . . 40 . . . . . . .', 0.8, 1, 2),
    line('Star', 'bell', '. . . . . . . . . . . . . 90? . .', 0.25, 1, 2),
  ], rack: { timbre: 0.25, tone: 0.42, decay: 0.7, hold: 0, body: 0.6, drift: 0.2, space: 0.45, size: 0.75, shimmer: 0.2, echo: 0.2, echoTime: 0.592, echoFeedback: 0.4 } },
  { name: 'Kalimba Rain', description: 'Small harmonic bells, no two bars the same.', bpm: 100, voices: [
    line('Drops', 'bell', '72! . 76? . 79 . . 81? . 84 . 79? 76 . 74? .', 0.4, 1, 1.5),
    line('Puddles', 'bell', '. 67 . . 64? . 69 . . . 67? . . 62 . .', 0.4, 1, 1.5),
    line('Root', 'fold', '48! . . . . . . . . . 45 . . . . .', 0.56, 1, 1.5),
    line('Far off', 'bell', '. . . 91? . . . . 88? . . . . . . 93?', 0.2, 1, 2),
  ], rack: { timbre: 0.12, tone: 0.55, decay: 0.45, hold: 0, body: 0.5, drift: 0.2, space: 0.4, size: 0.7, shimmer: 0.25, echo: 0.3, echoTime: 0.45, echoFeedback: 0.45 } },
  { name: 'Temple Clock', description: 'Struck metal in threes, fives and eights against each other.', bpm: 84, voices: [
    line('Threes', 'bell', '60! . . 60 . . 60 . . 63 . . 60 . . 55', 0.33, 1, 2),
    line('Fives', 'bell', '. . 67 . . . . 70 . . . . 67 . . .', 0.29, 1, 2),
    line('Gong', 'bell', '36! . . . . . . . . . . . . . . .', 0.59, 1, 2),
    line('Wood', 'fold', '. 84? . . 79 . 84? . . . 79 . . 84? . .', 0.23, 0.3, 0.6),
  ], rack: { timbre: 0.8, tone: 0.55, decay: 0.7, hold: 0, body: 0.8, drift: 0.3, space: 0.5, size: 0.85, shimmer: 0, echo: 0.15, echoTime: 0.536, echoFeedback: 0.4 } },
  { name: 'Random Walk', description: 'A random voltage picks each note\'s fold and length; accents open it.', bpm: 96, voices: [
    line('Walk', 'fold', '60! . 63 67? . 70 . 67! . 72? 70 . 63 . 58? .', 0.4, 0.5, 1.2),
    line('Reply', 'fold', '. 75? . . 79! . . . 82? . . 75 . . 79? .', 0.26, 0.5, 1.4),
    line('Ground', 'ladder', '36! . . . . . 43? . 34 . . . . . 41? .', 0.42, 1, 1),
    line('Spark', 'bell', '. . . 87? . . . . . . 91? . . . . 94?', 0.2, 1, 2),
  ], rack: { timbre: 0.45, tone: 0.5, decay: 0.45, hold: 0, body: 0.4, drift: 0.4, space: 0.35, size: 0.7, shimmer: 0, echo: 0.3, echoTime: 0.469, echoFeedback: 0.5,
    cables: [{ from: 'steps', to: 'timbre', amount: 0.45 }, { from: 'steps', to: 'decay', amount: 0.4 }, { from: 'light', to: 'tone', amount: 0.3 }, { from: 'slow', to: 'echo', amount: 0.25 }], rate: 0.95 } },
];
