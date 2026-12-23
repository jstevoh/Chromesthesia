import { paintLake } from '../firstRun/demoPicture';
import { FIRST_LIGHT_PALETTE } from '../firstRun/firstLight';
import type { Scene } from './draw';
import { koiPond, lanterns, lavaLamp } from './films';
import { aurora, nightCity, roseWindow, wildflowers } from './pictures';
import koiTall from './clips/koi-tall.mp4';
import koiWide from './clips/koi-wide.mp4';
import lanternsTall from './clips/lanterns-tall.mp4';
import lanternsWide from './clips/lanterns-wide.mp4';
import lavaTall from './clips/lava-tall.mp4';
import lavaWide from './clips/lava-wide.mp4';

// The pictures and videos the app ships with (roadmap 1.41), each paired with the patch it
// was made for. All are ours, drawn in code: MEDIA.md says how. A picture is drawn on the
// device in the shape of its screen; a video is one small file, fetched when it is picked.

export interface Demo {
  id: string;
  name: string;
  /** The patch it opens with, by name in App.tsx's PATCHES. */
  patch: string;
  /** The picture, or the video's frame for the menu. */
  scene: Scene;
  /** A video's file for an upright screen and a wide one. */
  clip?: { tall: string; wide: string };
  /** The points' colours over it. */
  palette: string[];
}

export const DEMOS: Demo[] = [
  { id: 'lake', name: 'Lake at Dusk', patch: 'First Light', scene: paintLake, palette: FIRST_LIGHT_PALETTE },
  { id: 'rose', name: 'Rose Window', patch: 'Temple Metal', scene: roseWindow, palette: ['#ffffff', '#ffe38a', '#9fe8ff'] },
  { id: 'city', name: 'Night City', patch: 'Ladder Steps', scene: nightCity, palette: ['#64e6ff', '#ff6fb1', '#ffffff'] },
  { id: 'meadow', name: 'Meadow', patch: 'Glass Strings', scene: wildflowers, palette: ['#ffffff', '#ffd86b', '#ff9ac2'] },
  { id: 'aurora', name: 'Aurora', patch: 'Bowed Horizon', scene: aurora, palette: ['#ffffff', '#ffc3f2', '#d9ff9f'] },
  { id: 'lanterns', name: 'Lanterns', patch: 'Music Box Weather', scene: lanterns, clip: { tall: lanternsTall, wide: lanternsWide }, palette: ['#ffffff', '#9fe8ff', '#ffe38a'] },
  { id: 'koi', name: 'Koi Pond', patch: 'Low Gate Garden', scene: koiPond, clip: { tall: koiTall, wide: koiWide }, palette: ['#ffffff', '#8ff5e4', '#ffd86b'] },
  { id: 'lava', name: 'Lava Lamp', patch: 'Slow Voltage', scene: lavaLamp, clip: { tall: lavaTall, wide: lavaWide }, palette: ['#ffffff', '#8ff5e4', '#ffe38a'] },
];
