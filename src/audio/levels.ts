// How loud each preset plays (roadmap 1.55).
//
// A patch's loudness comes out of its notes, envelope and effects together, and the patches
// used to be 30 LU apart. Each one is measured as the app plays it, and its trim here brings
// it to one level, after its effects so that its tone doesn't change. The numbers come from
// `node scripts/levels-check.mjs dist --all`, which prints the trim a new or changed preset
// needs; the check fails for a preset that has none.

/** Where the scanner patches sit, in LUFS at the default volumes: the Rack's middle patch. */
export const SCANNER_TARGET = -22;
/** Where the drones sit if their peaks allow it: a bed a little under the scanner. */
export const DRONE_TARGET = -25;
/** The most a patch is lifted: past this, opening its filter by hand would be a shock. */
export const MAX_LIFT = 18;

/** The name of the plain settings that Reset leaves, in both tables below. */
export const AFTER_RESET = 'After Reset';

/** dB for each scanner patch. The Rack's patches carry their own `level` and need none. */
export const SCANNER_TRIM: Record<string, number> = {
  'Stardust Memory': 18, 'Prism Shard': 18, 'Crystal Lattice': 17.5, 'Ancient Echoes': 16.5,
  'Cybernetic Dreams': 14, 'Glass Cathedral': 12.5, 'Void Walker': 11, 'Gravity Well': 10,
  'Digital Rain': 10, 'Volcanic Ash': 6, 'Deep Sea Echo': 9, 'Ghost Machine': 7, 'Even Steps': 7,
  'Plasma Storm': 3, 'Arctic Wind': 4.5, 'Celestial Helix': 3.5, Supernova: 1.5,
  'Dewdrop Morning': 1, 'Midnight Lullaby': 0.5, 'Aurora Borealis': 0, 'Cloud Nine': -0.5,
  'Midnight Synthwave': -1.5, 'Emerald Forest': -1, 'Deep to Bright': -1.5, Bioluminescence: -1.5,
  'Color Wheel': -2, 'Ethereal Clouds': -2.5, 'Crimson Tide': -4.5, 'First Light': -4,
  'Moonlit Garden': -4, 'Neon Pulse': -5.5, 'Solar Flare': -6, 'Velvet Dusk': -6, 'Binary Sunset': -6,
  Highlights: -6, 'Golden Hour': -6.5, 'Silk Threads': -7.5,
  Quartet: -4.5, 'Skipping Stones': 0,
  [AFTER_RESET]: 12.5,
};

/**
 * dB for each drone preset and patch. Those with deep notes stop short of the target, so that
 * no drone peaks over 0.75 with Drone Gain at 100 % (`npm run check:drone`).
 */
export const DRONE_TRIM: Record<string, number> = {
  'Crystal Caves': 11.5, 'Solar Wind': 9, 'Neon Underground': 6.5, 'Frozen Tundra': 6.5,
  'Healing Bells': 7.5, 'Stellar Nursery': 8.5, 'Industrial Pulse': 3.5, 'Ocean Lullaby': 5.5,
  Vortex: 3.5, 'Techno Grit': 3, 'Volcanic Rumble': 3, 'Northern Lights': 8.5, 'Starlit Canopy': 6,
  'Deep Space': 5.5, 'Cosmic Cathedral': 5, 'Angelic Choir': 6, 'Tectonic Plates': 1,
  'Industrial Hum': 5.5, 'Tremolo Choir': 7, Subterranean: 3, 'Ambient Shimmer': 5.5,
  'Tibetan Bowl': 4.5, 'Warm Embrace': 4, 'Deep Space Drone': 2, 'Ethereal Waves': 4.5,
  'Dark Matter': 1, 'Machine Room': 0,
  [AFTER_RESET]: 0,
  // The Rack's (src/rack/sections.ts) change by themselves: as loud as the loudest moment in hours of each
  // allows (`node scripts/rack-drones-peak-check.mjs --search`)
  'Slow Tide': 6, 'Bowed Cathedral': 3.3, 'Warm Voltage': 6.5, 'Singing Bowls': 5.5, 'Whole System': 5, 'Wandering Voltage': 3.5,
};

const gain = (db = 0) => Math.pow(10, db / 20);
/** The gain after a scanner patch's effects; 1 with no patch or one that isn't listed. */
export const scannerTrim = (name?: string) => gain(SCANNER_TRIM[name ?? '']);
/** The gain a drone preset or patch puts on Drone Gain. */
export const droneTrim = (name?: string) => gain(DRONE_TRIM[name ?? '']);
