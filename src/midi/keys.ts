// A keyboard that sets the scanner's root and scale (PLAN 14b). One key is the root. Three
// or more held together are a chord: its lowest key is the root, and the scale is the
// smallest one with all its notes, so C E G is Pentatonic Major and C E G B is Major.
import { SCALES, type ScaleName } from '../lib/perceptual';

export interface Key { root: number; scale: ScaleName | null; freq: number }

const LOWEST = 28, HIGHEST = 71; // E1 to B4: where the sixteen voices above the root can be heard

export function keyFromNotes(held: number[], pressed: number): Key {
  const chord = new Set(held).size >= 3;
  const low = chord ? Math.min(...held) : pressed;
  let scale: ScaleName | null = null;
  if (chord) {
    const pcs = [...new Set(held.map(n => (n - low) % 12))];
    for (const [name, notes] of Object.entries(SCALES) as [ScaleName, number[]][]) {
      if (name === 'Chromatic' || !pcs.every(pc => notes.includes(pc))) continue;
      if (!scale || notes.length < SCALES[scale].length) scale = name;
    }
  }
  let note = low;
  while (note < LOWEST) note += 12;
  while (note > HIGHEST) note -= 12;
  return { root: low % 12, scale, freq: 440 * Math.pow(2, (note - 69) / 12) };
}
