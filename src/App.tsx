/**
 * @license
 * SPDX-License-Identifier: BUSL-1.1
 * Build: 2026-03-28-v2
 */

import React, { useState, useRef, useEffect, useCallback, ChangeEvent, useMemo, MutableRefObject, FormEvent } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { asButton, keyIsTaken, pressByKey } from './a11y/keys';
import { PanelKeys } from './a11y/PanelKeys';
import FormulaField from './components/FormulaField';
import { ScanFormula } from './lib/scanFormula';
import ScanningVisuals from './components/ScanningVisuals';
import { errorOnce } from './lib/errorOnce';
import MappingPicker from './components/MappingPicker';
import { CLASSIC_MAPPING, DEFAULT_MAPPING, activeMapping, applyMapping, ownControls, type Borrowed, type MappingControls } from './mapping/presets';
import { namedHue, wheelPitchClass, type HueWheel } from './mapping/wheels';
import PitchColourPanel from './components/PitchColourPanel';
import RackPanel from './components/RackPanel';
import { Rack } from './rack/rack';
import { RACK_PATCHES } from './rack/patches';
import { RACK_VOICE_LEVEL, type RackModel, type RackSettings } from './rack/settings';
import { DRONE_DIALS, SEQ_DIALS, type RackDials } from './rack/bank';
import { RackSection, oscillatorWave, prepareRack } from './rack/section';
import { RACK_DRONES, RACK_SEQUENCES } from './rack/sections';
import RackSectionPanel, { RackWaves } from './components/RackSectionPanel';
import HeadroomPanel from './components/HeadroomPanel';
import VoicesPanel from './components/VoicesPanel';
import { FEW_MAX, bandSemis, filterOctaves, fixedLevelLift, pathPlace, pitchOf, rackVoiceOf, toneName, toneWaves, type VoiceCount } from './voices/voices';
import { CHANGE_RANGE, ChangeGate } from './voices/onChange';
import { buildDroneOutput, DRONE_DRIVE, type DroneOutput } from './audio/droneSaturation';
import { DroneEnvelope, buildDroneReverb, type DroneReverb } from './audio/droneEnvelope';
import { generateReverbIR } from './audio/reverbIR';
import { buildOutputStage, loudnessWeight, voiceCountGain, lfoDepth, tremolo, LFO_RANGES, BUS_BUDGET, CEILING_DB_DEFAULT, LOUDNESS_CONTOUR_DEFAULT, type OutputStage, type LfoTarget } from './audio/headroom';
import { SCALES, quantizeFrequency, rgbToHsl, readColour, voiceFrequency, voiceSpacingSemis, unisonCents, evolveBaseFreq, evolveFreqRange, type PitchMode, type ColourMode } from './lib/perceptual';
import {
  CHARACTER_EFFECTS, MOVEMENT_EFFECTS, DIFFUSION_EFFECTS, TEXTURE_EFFECTS, WAVE_TABLES,
  type CharacterEffect, type MovementEffect, type DiffusionEffect, type TextureEffect,
  type EffectParams, type WaveOption, type ImageTrait, type SoundParam,
} from './lib/choices';
import { applyFields, readSaved, SETTINGS, PATCH, type Patch, type Settings } from './patch/patchFormat';
import YourPatches from './patch/YourPatches';
import { pictureData, type OpenedPatch } from './patch/patchFile';
import { PATCH_KEY, SETTINGS_KEY, readStored, useAutosave } from './patch/deviceStore';
import { scheduleStepEnvelope, fadeOutStep } from './lib/stepEnvelope';
import { BACKGROUND_FILTERS, backgroundFilterCss, type BackgroundFilterId } from './lib/backgroundFilters';
import { StepScheduler, startTicker, swungStepDuration } from './lib/stepScheduler';
import { GateEnvelope, envelopeTimes, setVoiceLevel, ENVELOPE_LEAD } from './audio/scannerEnvelope';
import { moveEffect, dropEffect, filterCutoff, filterMode, reverseImpulse } from './audio/effectSettings';
import { buildEffect } from './audio/effectNodes';
import { ScannerClock, type ScannerStep } from './audio/scannerClock';
import { createAudioContext, resumeNow, watchAudio, type AudioRunState } from './audio/audioSession';
import { routeVideoSound } from './audio/videoSound';
import { drawShownPart, pointsRect, viewfinder } from './lib/shownPart';
import { scannerTrim, droneTrim } from './audio/levels';
import { useObjectUrlCleanup } from './lib/useObjectUrlCleanup';
import { useReleaseOnUnmount } from './crash/useReleaseOnUnmount';
import { audioFormats, videoFormats, pickFormat, downloadRecording } from './audio/recordingFormats';
import { startWavCapture, type Capture } from './audio/wavCapture';
import { startMediaCapture } from './audio/mediaCapture';
import { every, isBouncing, FRAME } from './bounce/offlineClock';
import { useBounce } from './bounce/useBounce';
import { BouncePanel, BounceProgress } from './bounce/BouncePanel';
import RecordingFormatPicker from './components/RecordingFormatPicker';
import { watchHeaderHeight } from './lib/headerHeight';
import { useMidi } from './midi/useMidi';
import { whileHidden } from './midi/whileHidden';
import MidiPanel from './components/MidiPanel';
import { FIRST_LIGHT, FIRST_LIGHT_COMPANIONS, FIRST_LIGHT_PALETTE } from './firstRun/firstLight';
import { useFirstRun } from './firstRun/useFirstRun';
import { TapToPlay, FirstHints } from './firstRun/FirstRun';
import { NoteNames, type ScanPoint } from './legend/NoteNames';
import { ConsentCard } from './consent/ConsentCard';
import { SoundLegend, useLegend } from './legend/SoundLegend';
import {
  trackMediaLoaded,
  trackFeelingLucky,
  trackPlaybackStart,
  trackPlaybackStop,
  trackEffectChange,
  trackModuleToggle,
  trackPanelOpen,
  trackPatchApplied,
  trackDronePatchApplied,
  trackSeqPresetApplied,
  trackRecordingStart,
  trackRecordingComplete,
  trackBounce,
  trackScanPresetChange,
  trackScaleChange,
  trackWebcamActivated,
  trackSessionConfig,
  trackWaveTableChange,
} from './lib/analytics';
import {
  Upload, 
  Play, 
  Pause, 
  RotateCcw, 
  Volume2, 
  VolumeX, 
  Settings2, 
  Waves, 
  Image as ImageIcon,
  Activity,
  Info,
  Sparkles,
  Music,
  Droplets,
  Video,
  Camera,
  Zap,
  Wind,
  Cloud,
  Layers,
  ChevronDown,
  ChevronUp,
  BookOpen,
  Cpu,
  Circle,
  Sliders,
  Square,
  X,
  XCircle,
  Eye,
  Palette,
  Link2,
  Target,
  Clock,
  RefreshCw
} from 'lucide-react';
// --- Constants & Types ---

const SCAN_SPEED = 0.02; // Time increment per frame
const SAMPLE_POINTS = 16;
const BASE_FREQ = 110;

const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

const VISUAL_PALETTES = [
  { name: 'Cyberpunk', colors: ['#ff00ff', '#00ffff', '#ffff00'] },
  { name: 'Matrix', colors: ['#00ff00', '#003300', '#008800'] },
  { name: 'Sunset', colors: ['#ff5e62', '#ff9966', '#ffcc33'] },
  { name: 'Ocean', colors: ['#00c6ff', '#0072ff', '#00d2ff'] },
  { name: 'Vaporwave', colors: ['#ff71ce', '#01cdfe', '#05ffa1'] },
  { name: 'Monochrome', colors: ['#ffffff', '#888888', '#333333'] },
];

type VoiceType = 'melody' | 'kick' | 'snare' | 'hihat';

// Per-effect parameter definitions for multi-control UI
interface EffectParamDef {
  id: string;
  label: string;
  default: number;
  min?: number;
  max?: number;
  step?: number;
}

const EFFECT_PARAMS: Record<string, EffectParamDef[]> = {
  'none': [],
  // Character Effects
  'drive': [
    { id: 'drive', label: 'Drive', default: 0.5 },
    { id: 'tone', label: 'Tone', default: 0.7 },
    { id: 'mix', label: 'Mix', default: 1.0 },
  ],
  'sweeten': [
    { id: 'compression', label: 'Compression', default: 0.5 },
    { id: 'warmth', label: 'Warmth', default: 0.3 },
    { id: 'bass', label: 'Bass Boost', default: 0.4 },
  ],
  'fuzz': [
    { id: 'fuzz', label: 'Fuzz', default: 0.5 },
    { id: 'tone', label: 'Tone', default: 0.6 },
    { id: 'mix', label: 'Mix', default: 0.8 },
  ],
  'howl': [
    { id: 'drive', label: 'Drive', default: 0.5 },
    { id: 'frequency', label: 'Frequency', default: 0.5 },
    { id: 'resonance', label: 'Resonance', default: 0.5 },
  ],
  'swell': [
    { id: 'attack', label: 'Attack', default: 0.5 },
    { id: 'sustain', label: 'Sustain', default: 0.7 },
  ],
  'crush': [
    { id: 'bitDepth', label: 'Bit Depth', default: 0.5 },
    { id: 'saturation', label: 'Saturation', default: 0.3 },
    { id: 'mix', label: 'Mix', default: 0.8 },
  ],
  // Movement Effects
  'doubler': [
    { id: 'delay', label: 'Delay', default: 0.5 },
    { id: 'mix', label: 'Mix', default: 0.5 },
    { id: 'detune', label: 'Detune', default: 0.3 },
  ],
  'vibrato': [
    { id: 'rate', label: 'Rate', default: 0.5 },
    { id: 'depth', label: 'Depth', default: 0.5 },
  ],
  'phaser': [
    { id: 'rate', label: 'Rate', default: 0.5 },
    { id: 'depth', label: 'Depth', default: 0.5 },
    { id: 'feedback', label: 'Feedback', default: 0.4 },
  ],
  'tremolo': [
    { id: 'rate', label: 'Rate', default: 0.5 },
    { id: 'depth', label: 'Depth', default: 0.5 },
  ],
  'pitch': [
    { id: 'shift', label: 'Shift', default: 0.5 },
    { id: 'mix', label: 'Mix', default: 0.5 },
  ],
  'vortex': [
    { id: 'rate', label: 'Rate', default: 0.5 },
    { id: 'depth', label: 'Depth', default: 0.5 },
    { id: 'feedback', label: 'Feedback', default: 0.5 },
  ],
  // Diffusion Effects
  'cascade': [
    { id: 'time', label: 'Delay Time', default: 0.5 },
    { id: 'feedback', label: 'Feedback', default: 0.5 },
    { id: 'tone', label: 'Tone', default: 0.6 },
  ],
  'reels': [
    { id: 'time', label: 'Time', default: 0.5 },
    { id: 'feedback', label: 'Feedback', default: 0.5 },
    { id: 'wow', label: 'Wow/Flutter', default: 0.4 },
    { id: 'tone', label: 'Tone', default: 0.6 },
  ],
  'space': [
    { id: 'size', label: 'Size', default: 0.5 },
    { id: 'decay', label: 'Decay', default: 0.5 },
    { id: 'brightness', label: 'Brightness', default: 0.5 },
    { id: 'mix', label: 'Mix', default: 0.5 },
    { id: 'predelay', label: 'Pre-Delay', default: 0.3 },
  ],
  'collage': [
    { id: 'density', label: 'Density', default: 0.5 },
    { id: 'spread', label: 'Spread', default: 0.5 },
    { id: 'mix', label: 'Mix', default: 0.5 },
  ],
  'reverse': [
    { id: 'time', label: 'Time', default: 0.5 },
    { id: 'mix', label: 'Mix', default: 0.5 },
  ],
  'echo': [
    { id: 'time', label: 'Delay Time', default: 0.5 },
    { id: 'feedback', label: 'Feedback', default: 0.5 },
    { id: 'tone', label: 'Tone', default: 0.6 },
    { id: 'modulation', label: 'Modulation', default: 0.3 },
  ],
  // Texture Effects
  'filter': [
    { id: 'cutoff', label: 'Cutoff', default: 0.08 },
    { id: 'resonance', label: 'Resonance', default: 0.3 },
    { id: 'mode', label: 'LP → HP', default: 0.0 },
  ],
  'squash': [
    { id: 'threshold', label: 'Threshold', default: 0.5 },
    { id: 'ratio', label: 'Ratio', default: 0.5 },
    { id: 'attack', label: 'Attack', default: 0.3 },
    { id: 'release', label: 'Release', default: 0.5 },
  ],
  'cassette': [
    { id: 'bandwidth', label: 'Bandwidth', default: 0.5 },
    { id: 'noise', label: 'Noise', default: 0.3 },
    { id: 'wow', label: 'Wow', default: 0.3 },
  ],
  'broken': [
    { id: 'bitDepth', label: 'Bit Depth', default: 0.5 },
    { id: 'mix', label: 'Mix', default: 0.8 },
  ],
  'interference': [
    { id: 'frequency', label: 'Frequency', default: 0.5 },
    { id: 'amount', label: 'Amount', default: 0.3 },
  ],
  'radio': [
    { id: 'bandwidth', label: 'Bandwidth', default: 0.5 },
    { id: 'noise', label: 'Noise', default: 0.3 },
    { id: 'crunch', label: 'Crunch', default: 0.4 },
  ],
};

const getDefaultParams = (effectId: string): EffectParams => {
  const defs = EFFECT_PARAMS[effectId] || [];
  return Object.fromEntries(defs.map(p => [p.id, p.default]));
};

// Convert a single amount value to multi-params (primary param gets the amount, rest use defaults)
const amountToParams = (effectId: string, amount: number): EffectParams => {
  const defs = EFFECT_PARAMS[effectId] || [];
  if (defs.length === 0) return {};
  const params = getDefaultParams(effectId);
  params[defs[0].id] = amount; // primary param takes the amount
  return params;
};

// A click in an effect selector: a new effect starts from its defaults, the current one keeps
// its settings. Only the selectors do this; a patch brings its own settings (PLAN 4).
const pickEffect = (current: string, next: string, setEffect: (e: any) => void, setParams: (p: EffectParams) => void) => {
  if (next === current) return;
  setEffect(next);
  setParams(getDefaultParams(next));
};

// The settings each effect module was last given, to tell which one a change is for.
const lastEffectParams = new WeakMap<object, EffectParams>();

interface ScanPreset {
  name: string;
  formulaX: string;
  formulaY: string;
  description: string;
}

const SCAN_PRESETS: ScanPreset[] = [
  {
    name: "Horizontal Scan",
    formulaX: "(t * 500) % w",
    formulaY: "(i / n) * h",
    description: "Classic left-to-right linear scan."
  },
  {
    name: "Vertical Scan",
    formulaX: "(i / n) * w",
    formulaY: "(t * 500) % h",
    description: "Classic top-to-bottom linear scan."
  },
  {
    name: "Circular Orbit",
    formulaX: "w/2 + Math.cos(t + i*0.2) * (h/3)",
    formulaY: "h/2 + Math.sin(t + i*0.2) * (h/3)",
    description: "Oscillators orbit the center in a circular path."
  },
  {
    name: "Lissajous Curve",
    formulaX: "w/2 + Math.sin(t * 2 + i*0.1) * (w/2.5)",
    formulaY: "h/2 + Math.cos(t * 3 + i*0.1) * (h/2.5)",
    description: "Complex harmonic motion creating intricate patterns."
  },
  {
    name: "Expanding Spiral",
    formulaX: "w/2 + Math.cos(t * 5 + i*0.1) * ((t * 50) % (h/2))",
    formulaY: "h/2 + Math.sin(t * 5 + i*0.1) * ((t * 50) % (h/2))",
    description: "A spiral that resets as it reaches the edges."
  },
  {
    name: "Wave Interference",
    formulaX: "(i/n) * w",
    formulaY: "h/2 + Math.sin(t * 2 + i) * (h/4) + Math.cos(t * 3) * (h/8)",
    description: "Oscillators follow a complex wave interference pattern."
  },
  {
    name: "DNA Helix",
    formulaX: "w/2 + Math.sin(t * 4 + (i%2)*Math.PI + i*0.2) * (w/4)",
    formulaY: "(t * 200 + i*20) % h",
    description: "A double helix structure scanning vertically."
  },
  {
    name: "Diamond Grid",
    formulaX: "w/2 + ((i % 4) - 1.5) * (w/5) + Math.sin(t + i) * 10",
    formulaY: "h/2 + (Math.floor(i / 4) - 1.5) * (h/5) + Math.cos(t + i) * 10",
    description: "Oscillators arranged in a vibrating diamond grid."
  },
  {
    name: "Chaotic Pendulum",
    formulaX: "w/2 + Math.sin(t * 1.5 + i) * (w/3) * Math.cos(t * 0.5)",
    formulaY: "h/2 + Math.cos(t * 1.2 + i) * (h/3) * Math.sin(t * 0.7)",
    description: "Complex non-linear motion mimicking a chaotic pendulum."
  },
  {
    name: "Zig-Zag Pulse",
    formulaX: "(t * 400 + i * 20) % w",
    formulaY: "h/2 + Math.abs(((t * 600 + i * 40) % (h * 2)) - h) - h/2",
    description: "Sharp geometric zig-zag patterns across the matrix."
  },
  {
    name: "Star Constellation",
    formulaX: "w/2 + Math.cos(t + (i % 5) * (Math.PI * 2 / 5)) * (h/3) * (0.5 + 0.5 * Math.sin(t * 3))",
    formulaY: "h/2 + Math.sin(t + (i % 5) * (Math.PI * 2 / 5)) * (h/3) * (0.5 + 0.5 * Math.sin(t * 3))",
    description: "Pulsing star-shaped paths with harmonic expansion."
  },
  {
    name: "Quantum Swarm",
    formulaX: "w/2 + Math.sin(t + i) * (w/4) + Math.sin(t * 2.3 + i * 2) * (w/8)",
    formulaY: "h/2 + Math.cos(t * 0.7 + i) * (h/4) + Math.cos(t * 3.1 + i * 1.5) * (h/8)",
    description: "Fluid, organic swarming motion with quantum-like jitter."
  },
  {
    name: "Infinity Loop",
    formulaX: "w/2 + Math.sin(t * 2 + i * 0.1) * (w/3)",
    formulaY: "h/2 + Math.sin(t * 4 + i * 0.1) * (h/6)",
    description: "Classic figure-eight infinity path."
  },
  {
    name: "Vortex Ripple",
    formulaX: "w/2 + Math.cos(t * 3 + i) * (w/4) * Math.sin(t * 0.5)",
    formulaY: "h/2 + Math.sin(t * 3 + i) * (h/4) * Math.cos(t * 0.5)",
    description: "A swirling vortex that ripples through the matrix."
  },
  {
    name: "Fractal Pulse",
    formulaX: "w/2 + Math.sin(t * 10 + i) * (w/8) + Math.cos(t * 2) * (w/4)",
    formulaY: "h/2 + Math.cos(t * 10 + i) * (h/8) + Math.sin(t * 2) * (h/4)",
    description: "High-frequency fractal-like vibrations."
  },
  {
    name: "Neon Rain",
    formulaX: "(i * (w/n) + Math.sin(t) * 20) % w",
    formulaY: "(t * 800 + i * 50) % h",
    description: "Vertical streaks mimicking falling digital rain."
  },
  {
    name: "Geometric Web",
    formulaX: "w/2 + Math.cos(t + i * Math.PI/4) * (w/3)",
    formulaY: "h/2 + Math.sin(t * 1.5 + i * Math.PI/2) * (h/3)",
    description: "Angular, geometric paths forming a shifting web."
  },
  {
    name: "Solar Flare",
    description: "Explosive radial patterns with high energy.",
    formulaX: "w/2 + Math.cos(t*5 + i/16 * Math.PI * 2) * (w/4 + Math.sin(t*10) * w/10)",
    formulaY: "h/2 + Math.sin(t*5 + i/16 * Math.PI * 2) * (h/4 + Math.cos(t*10) * h/10)"
  },
  {
    name: "Tidal Wave",
    description: "Fluid, rolling wave patterns.",
    formulaX: "i/16 * w",
    formulaY: "h/2 + Math.sin(t + i/16 * Math.PI * 2) * h/4 + Math.sin(t*2 + i/16 * Math.PI * 4) * h/8"
  },
  {
    name: "Digital Rain",
    description: "Cascading vertical patterns.",
    formulaX: "(i % 10) / 10 * w",
    formulaY: "((t * 2 + i/16) % 1) * h"
  },
  {
    name: "Radial Burst",
    formulaX: "w/2 + Math.cos(i * (Math.PI * 2 / n)) * ((t * 200) % (w/2))",
    formulaY: "h/2 + Math.sin(i * (Math.PI * 2 / n)) * ((t * 200) % (h/2))",
    description: "Oscillators burst from the center in a radial pattern."
  },
  {
    name: "Double Lissajous",
    formulaX: "w/2 + Math.sin(t * 1.5 + i*0.1) * (w/4) + Math.sin(t * 3.5) * (w/8)",
    formulaY: "h/2 + Math.cos(t * 2.5 + i*0.1) * (h/4) + Math.cos(t * 4.5) * (h/8)",
    description: "Two overlapping Lissajous curves for complex motion."
  },
  {
    name: "Sine Wave Cascade",
    formulaX: "(i/n) * w",
    formulaY: "h/2 + Math.sin(t * 3 + i * 0.5) * (h/3)",
    description: "A cascading sine wave moving through the oscillators."
  },
  {
    name: "Square Wave Grid",
    formulaX: "w/2 + (Math.abs((t * 200 + i * 50) % w - w/2) - w/4) * 2",
    formulaY: "h/2 + (Math.abs((t * 150 + i * 30) % h - h/2) - h/4) * 2",
    description: "Oscillators moving in a sharp, square-like grid pattern."
  },
  {
    name: "Circular Pulse",
    formulaX: "w/2 + Math.cos(i * (Math.PI * 2 / n)) * (h/4) * (1 + 0.5 * Math.sin(t * 4))",
    formulaY: "h/2 + Math.sin(i * (Math.PI * 2 / n)) * (h/4) * (1 + 0.5 * Math.sin(t * 4))",
    description: "A ring of oscillators that pulses in and out."
  },
  {
    name: "Diagonal Scan",
    formulaX: "(t * 300 + i * 20) % w",
    formulaY: "(t * 300 + i * 20) % h",
    description: "A linear scan that moves diagonally across the image."
  },
  {
    name: "Random Walk",
    formulaX: "w/2 + Math.sin(t * 10 + i) * 50 + Math.cos(t * 3.7) * 100",
    formulaY: "h/2 + Math.cos(t * 11 + i) * 50 + Math.sin(t * 4.2) * 100",
    description: "Jittery, pseudo-random motion across the matrix."
  },
  {
    name: "Heart Shape",
    formulaX: "w/2 + 16 * Math.pow(Math.sin(t + i*0.1), 3) * 10",
    formulaY: "h/2 - (13 * Math.cos(t + i*0.1) - 5 * Math.cos(2*(t + i*0.1)) - 2 * Math.cos(3*(t + i*0.1)) - Math.cos(4*(t + i*0.1))) * 10",
    description: "Oscillators follow a mathematical heart curve."
  },
  {
    name: "Butterfly Curve",
    formulaX: "w/2 + Math.sin(t + i*0.1) * (Math.exp(Math.cos(t + i*0.1)) - 2 * Math.cos(4 * (t + i*0.1)) - Math.pow(Math.sin((t + i*0.1) / 12), 5)) * 40",
    formulaY: "h/2 - Math.cos(t + i*0.1) * (Math.exp(Math.cos(t + i*0.1)) - 2 * Math.cos(4 * (t + i*0.1)) - Math.pow(Math.sin((t + i*0.1) / 12), 5)) * 40",
    description: "Complex, organic motion following a butterfly curve."
  },
  {
    name: "Spiral Galaxy",
    formulaX: "w/2 + (i/n) * (w/2) * Math.cos(t * 2 + i * 0.5)",
    formulaY: "h/2 + (i/n) * (h/2) * Math.sin(t * 2 + i * 0.5)",
    description: "A rotating spiral galaxy pattern."
  },
  {
    name: "Star Field",
    formulaX: "(Math.sin(i * 123.45 + t * 0.1) * 0.5 + 0.5) * w",
    formulaY: "(Math.cos(i * 678.90 + t * 0.1) * 0.5 + 0.5) * h",
    description: "Oscillators scattered like stars in a field."
  },
  {
    name: "Grid Morph",
    formulaX: "((i % 4) / 3) * w * (0.8 + 0.2 * Math.sin(t))",
    formulaY: "(Math.floor(i / 4) / 3) * h * (0.8 + 0.2 * Math.cos(t))",
    description: "A grid that expands and contracts rhythmically."
  },
  {
    name: "Diamond Pulse",
    formulaX: "w/2 + (Math.abs((i % 4) - 1.5) - 0.75) * (w/2) * Math.sin(t)",
    formulaY: "h/2 + (Math.abs(Math.floor(i / 4) - 1.5) - 0.75) * (h/2) * Math.cos(t)",
    description: "A diamond-shaped arrangement that pulses."
  },
  {
    name: "Vertical Wave",
    formulaX: "(i/n) * w",
    formulaY: "h/2 + Math.sin(t * 5 + i * 0.8) * (h/2.5)",
    description: "A fast-moving vertical wave."
  },
  {
    name: "Horizontal Wave",
    formulaX: "w/2 + Math.cos(t * 5 + i * 0.8) * (w/2.5)",
    formulaY: "(i/n) * h",
    description: "A fast-moving horizontal wave."
  },
  {
    name: "Circular Ripple",
    formulaX: "w/2 + Math.cos(i * 0.4) * (h/3) * Math.sin(t + i*0.1)",
    formulaY: "h/2 + Math.sin(i * 0.4) * (h/3) * Math.sin(t + i*0.1)",
    description: "Rippling circular motion."
  },
  {
    name: "Square Spiral",
    formulaX: "w/2 + Math.max(-1, Math.min(1, Math.cos(t*2 + i*0.1))) * (t*20 % (w/2))",
    formulaY: "h/2 + Math.max(-1, Math.min(1, Math.sin(t*2 + i*0.1))) * (t*20 % (h/2))",
    description: "A spiral that moves in square steps."
  },
  {
    name: "Cross Scan",
    formulaX: "i < n/2 ? (t * 400) % w : w/2",
    formulaY: "i < n/2 ? h/2 : (t * 400) % h",
    description: "Simultaneous horizontal and vertical scans."
  },
  {
    name: "Orbital Dance",
    formulaX: "w/2 + Math.cos(t * 1.1 + i) * (w/4) + Math.cos(t * 2.2) * (w/10)",
    formulaY: "h/2 + Math.sin(t * 1.3 + i) * (h/4) + Math.sin(t * 2.5) * (h/10)",
    description: "Complex orbital paths that dance around each other."
  },
  {
    name: "Quantum Tunneling",
    formulaX: "(Math.floor(t * 5 + i) * 123.456) % w",
    formulaY: "(Math.floor(t * 5 + i) * 789.012) % h",
    description: "Rapid, discrete jumps between positions."
  }
];

const PATCHES = [
  {
    name: "Ethereal Clouds",
    description: "Lush, evolving ambient textures using circular scanning and deep space reverb.",
    icon: Sparkles,
    settings: {
      baseFreq: 220,
      freqRange: 440,
      freqMod: 100,
      ampMod: 0.8,
      cutoffMod: 2000,
      qMod: 5,
      scanSpeed: 0.5,
      scanScale: 1.5,
      scanCenterX: 0.5,
      scanCenterY: 0.5,
      formulaX: "w/2 + Math.cos(t + i*0.2) * (h/3)",
      formulaY: "h/2 + Math.sin(t + i*0.2) * (h/3)",
      activePreset: 2,
      enabledVoices: [true, true, true, true, false, false, false, false, true, true, true, true, false, false, false, false],
      isSequencerEnabled: false,
      bpm: 60,
      scaleName: 'Pentatonic Major' as const,
      rootNoteIndex: 0,
      isEvolving: true,
      mutationAmount: 0.05,
      sequenceLength: 32,
      quantizeAmount: 1.0,
      characterEffect: 'sweeten' as const,
      movementEffect: 'vibrato' as const,
      diffusionEffect: 'space' as const,
      textureEffect: 'filter' as const,
      characterParams: { compression: 0.6, warmth: 0.5, bass: 0.7 },
      movementParams: { rate: 0.2, depth: 0.4 },
      diffusionParams: { size: 0.85, decay: 0.9, brightness: 0.6, mix: 0.8, predelay: 0.4 },
      textureParams: { cutoff: 0.35, resonance: 0.2, mode: 0.0 },
      adsr: { attack: 0.8, decay: 0.4, sustain: 0.7, release: 1.5 }
    },
    droneSettings: {
      isDroneEnabled: true,
      isDroneSequencerEnabled: true,
      droneMasterVolume: 0.4,
      droneFilterCutoff: 800,
      droneFilterResonance: 2,
      droneVoices: [
        { type: 'sine', freq: 55, volume: 0.6, detune: 2, pan: -0.4, adsr: { attack: 1.0, decay: 0.5, sustain: 0.8, release: 2.0 } },
        { type: 'sine', freq: 110, volume: 0.4, detune: -2, pan: 0.4, adsr: { attack: 1.5, decay: 0.8, sustain: 0.7, release: 2.5 } },
        { type: 'sine', freq: 164.81, volume: 0.3, detune: 0, pan: -0.2, adsr: { attack: 2.0, decay: 1.0, sustain: 0.6, release: 3.0 } },
        { type: 'sine', freq: 220, volume: 0.2, detune: 4, pan: 0.2, adsr: { attack: 2.5, decay: 1.2, sustain: 0.5, release: 3.5 } }
      ],
      droneSequencerBpm: 60,
      droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Sub', type: 'sine', steps: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.8, 0.5, 0.5, 0.5, 0.8, 0.5, 0.5, 0.5, 0.8, 0.5, 0.5, 0.5, 0.8, 0.5, 0.5, 0.5], adsr: { attack: 0.1, decay: 0.2, sustain: 0.5, release: 0.5 } },
        { name: 'Bass', type: 'sine', steps: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false], pitch: [48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48], volume: [0.5, 0.5, 0.6, 0.5, 0.5, 0.5, 0.6, 0.5, 0.5, 0.5, 0.6, 0.5, 0.5, 0.5, 0.6, 0.5], adsr: { attack: 0.05, decay: 0.1, sustain: 0.3, release: 0.2 } },
        { name: 'Pad', type: 'sine', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60], volume: [0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2], adsr: { attack: 0.5, decay: 0.5, sustain: 1.0, release: 1.0 } },
        { name: 'Perc', type: 'auto', steps: [false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5], adsr: { attack: 0.01, decay: 0.05, sustain: 0.1, release: 0.1 } }
      ]
    }
  },
  {
    name: "Neon Pulse",
    description: "Driving rhythmic sequence with aggressive drive and synchronized delays.",
    icon: Zap,
    settings: {
      baseFreq: 110,
      freqRange: 220,
      freqMod: 300,
      ampMod: 0.8,
      cutoffMod: 5000,
      qMod: 6,
      scanSpeed: 2.0,
      scanScale: 0.8,
      scanCenterX: 0.5,
      scanCenterY: 0.5,
      formulaX: "(t * 500) % w",
      formulaY: "(i / n) * h",
      activePreset: 0,
      enabledVoices: [true, false, true, false, true, false, true, false, true, false, true, false, true, false, true, false],
      isSequencerEnabled: true,
      bpm: 128,
      scaleName: 'Minor' as const,
      rootNoteIndex: 2,
      isEvolving: false,
      mutationAmount: 0.2,
      sequenceLength: 16,
      quantizeAmount: 1.0,
      characterEffect: 'drive' as const,
      movementEffect: 'tremolo' as const,
      diffusionEffect: 'cascade' as const,
      textureEffect: 'squash' as const,
      characterParams: { drive: 0.3, tone: 0.7, mix: 0.5 },
      movementParams: { rate: 0.5, depth: 0.5 },
      diffusionParams: { time: 0.3, feedback: 0.3, tone: 0.7 },
      textureParams: { threshold: 0.6, ratio: 0.5, attack: 0.01, release: 0.2 },
      adsr: { attack: 0.05, decay: 0.25, sustain: 0.5, release: 0.3 }
    },
    droneSettings: {
      isDroneEnabled: true,
      isDroneSequencerEnabled: true,
      droneMasterVolume: 0.5,
      droneFilterCutoff: 1200,
      droneFilterResonance: 5,
      droneVoices: [
        { type: 'sawtooth', freq: 55, volume: 0.4, detune: 10, pan: -0.5, adsr: { attack: 0.01, decay: 0.1, sustain: 0.5, release: 0.1 } },
        { type: 'sawtooth', freq: 55, volume: 0.4, detune: -10, pan: 0.5, adsr: { attack: 0.01, decay: 0.1, sustain: 0.5, release: 0.1 } },
        { type: 'square', freq: 110, volume: 0.3, detune: 5, pan: -0.2, adsr: { attack: 0.05, decay: 0.2, sustain: 0.4, release: 0.2 } },
        { type: 'square', freq: 110, volume: 0.3, detune: -5, pan: 0.2, adsr: { attack: 0.05, decay: 0.2, sustain: 0.4, release: 0.2 } }
      ],
      droneSequencerBpm: 128,
      droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Sub', type: 'sine', steps: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [1.0, 0.5, 0.5, 0.5, 1.0, 0.5, 0.5, 0.5, 1.0, 0.5, 0.5, 0.5, 1.0, 0.5, 0.5, 0.5], adsr: { attack: 0.01, decay: 0.1, sustain: 0.2, release: 0.1 } },
        { name: 'Bass', type: 'sawtooth', steps: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.8, 0.5, 0.8, 0.5, 0.8, 0.5, 0.8, 0.5, 0.8, 0.5, 0.8, 0.5, 0.8, 0.5, 0.8, 0.5], adsr: { attack: 0.01, decay: 0.1, sustain: 0.3, release: 0.1 } },
        { name: 'Lead', type: 'square', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [48, 51, 53, 55, 58, 60, 63, 65, 67, 70, 72, 75, 77, 79, 82, 84], volume: [0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4], adsr: { attack: 0.01, decay: 0.05, sustain: 0.2, release: 0.05 } },
        { name: 'Perc', type: 'auto', steps: [true, false, true, false, true, false, true, false, true, false, true, false, true, false, true, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.6, 0.5, 0.6, 0.5, 0.6, 0.5, 0.6, 0.5, 0.6, 0.5, 0.6, 0.5, 0.6, 0.5, 0.6, 0.5], adsr: { attack: 0.001, decay: 0.02, sustain: 0.0, release: 0.02 } }
      ]
    }
  },
  {
    name: "Midnight Synthwave",
    description: "Driving, cinematic 80s-inspired sequence with deep bass and tape-like textures.",
    icon: Music,
    settings: {
      baseFreq: 82.41,
      freqRange: 329.63,
      freqMod: 200,
      ampMod: 0.8,
      cutoffMod: 3500,
      qMod: 6,
      scanSpeed: 1.0,
      scanScale: 1.0,
      scanCenterX: 0.5,
      scanCenterY: 0.5,
      formulaX: "(t * 500) % w",
      formulaY: "(i / n) * h",
      activePreset: 0,
      enabledVoices: [true, false, true, false, true, false, true, false, true, false, true, false, true, false, true, false],
      isSequencerEnabled: true,
      bpm: 115,
      scaleName: 'Minor' as const,
      rootNoteIndex: 4,
      isEvolving: true,
      mutationAmount: 0.1,
      sequenceLength: 32,
      quantizeAmount: 1.0,
      characterEffect: 'drive' as const,
      movementEffect: 'doubler' as const,
      diffusionEffect: 'reels' as const,
      textureEffect: 'cassette' as const,
      characterParams: { drive: 0.2, tone: 0.6, mix: 0.45 },
      movementParams: { delay: 0.3, mix: 0.4, detune: 0.3 },
      diffusionParams: { time: 0.5, feedback: 0.3, wow: 0.3, tone: 0.55 },
      textureParams: { bandwidth: 0.5, noise: 0.15, wow: 0.3 },
      adsr: { attack: 0.1, decay: 0.35, sustain: 0.5, release: 0.5 }
    },
    droneSettings: {
      isDroneEnabled: true,
      isDroneSequencerEnabled: true,
      droneMasterVolume: 0.6,
      droneFilterCutoff: 600,
      droneFilterResonance: 3,
      droneVoices: [
        { type: 'sawtooth', freq: 41.2, volume: 0.7, detune: 5, pan: -0.3, adsr: { attack: 0.1, decay: 0.2, sustain: 0.8, release: 0.5 } },
        { type: 'sawtooth', freq: 82.41, volume: 0.5, detune: -5, pan: 0.3, adsr: { attack: 0.1, decay: 0.2, sustain: 0.8, release: 0.5 } },
        { type: 'triangle', freq: 123.47, volume: 0.4, detune: 0, pan: 0.0, adsr: { attack: 0.2, decay: 0.4, sustain: 0.6, release: 0.8 } },
        { type: 'sine', freq: 164.81, volume: 0.3, detune: 2, pan: 0.5, adsr: { attack: 0.3, decay: 0.5, sustain: 0.5, release: 1.0 } }
      ],
      droneSequencerBpm: 115,
      droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Sub', type: 'sine', steps: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false], pitch: [28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28], volume: [0.9, 0.5, 0.5, 0.5, 0.9, 0.5, 0.5, 0.5, 0.9, 0.5, 0.5, 0.5, 0.9, 0.5, 0.5, 0.5], adsr: { attack: 0.05, decay: 0.1, sustain: 0.4, release: 0.2 } },
        { name: 'Bass', type: 'sawtooth', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [40, 40, 40, 40, 43, 43, 43, 43, 45, 45, 45, 45, 40, 40, 40, 40], volume: [0.6, 0.5, 0.6, 0.5, 0.6, 0.5, 0.6, 0.5, 0.6, 0.5, 0.6, 0.5, 0.6, 0.5, 0.6, 0.5], adsr: { attack: 0.02, decay: 0.1, sustain: 0.3, release: 0.1 } },
        { name: 'Lead', type: 'triangle', steps: [false, false, false, false, true, true, false, false, true, true, false, false, true, true, false, false], pitch: [64, 64, 64, 64, 67, 67, 67, 67, 69, 69, 69, 69, 64, 64, 64, 64], volume: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5], adsr: { attack: 0.1, decay: 0.2, sustain: 0.5, release: 0.3 } },
        { name: 'Perc', type: 'auto', steps: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.7, 0.5, 0.7, 0.5, 0.7, 0.5, 0.7, 0.5, 0.7, 0.5, 0.7, 0.5, 0.7, 0.5, 0.7, 0.5], adsr: { attack: 0.005, decay: 0.05, sustain: 0.0, release: 0.05 } }
      ]
    }
  },
  {
    name: "Celestial Helix",
    description: "Shimmering, generative melodies following a double helix path with lush space reverb.",
    icon: Sparkles,
    settings: {
      baseFreq: 440,
      freqRange: 880,
      freqMod: 200,
      ampMod: 0.8,
      cutoffMod: 5000,
      qMod: 5,
      scanSpeed: 0.8,
      scanScale: 1.2,
      scanCenterX: 0.5,
      scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t * 4 + (i%2)*Math.PI + i*0.2) * (w/4)",
      formulaY: "(t * 200 + i*20) % h",
      activePreset: 6,
      enabledVoices: [true, true, true, true, false, false, false, false, true, true, true, true, false, false, false, false],
      isSequencerEnabled: true,
      bpm: 90,
      scaleName: 'Lydian' as const,
      rootNoteIndex: 0,
      isEvolving: true,
      mutationAmount: 0.15,
      sequenceLength: 32,
      quantizeAmount: 1.0,
      characterEffect: 'sweeten' as const,
      movementEffect: 'vibrato' as const,
      diffusionEffect: 'space' as const,
      textureEffect: 'filter' as const,
      characterParams: { compression: 0.3, warmth: 0.4, bass: 0.2 },
      movementParams: { rate: 0.6, depth: 0.7 },
      diffusionParams: { size: 0.9, decay: 0.85, brightness: 0.7, mix: 0.85, predelay: 0.3 },
      textureParams: { cutoff: 0.25, resonance: 0.15, mode: 0.0 },
      adsr: { attack: 0.4, decay: 0.6, sustain: 0.6, release: 1.2 }
    },
    droneSettings: {
      isDroneEnabled: true,
      isDroneSequencerEnabled: true,
      droneMasterVolume: 0.3,
      droneFilterCutoff: 3000,
      droneFilterResonance: 8,
      droneVoices: [
        { type: 'sine', freq: 440, volume: 0.4, detune: 0, pan: -0.6, adsr: { attack: 2.0, decay: 1.0, sustain: 0.7, release: 2.0 } },
        { type: 'sine', freq: 659.25, volume: 0.3, detune: 5, pan: 0.6, adsr: { attack: 2.5, decay: 1.2, sustain: 0.6, release: 2.5 } },
        { type: 'sine', freq: 880, volume: 0.2, detune: -5, pan: -0.2, adsr: { attack: 3.0, decay: 1.5, sustain: 0.5, release: 3.0 } },
        { type: 'triangle', freq: 220, volume: 0.5, detune: 2, pan: 0.2, adsr: { attack: 1.5, decay: 0.8, sustain: 0.8, release: 1.5 } }
      ],
      droneSequencerBpm: 90,
      droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Sub', type: 'sine', steps: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.6, 0.4, 0.4, 0.4, 0.6, 0.4, 0.4, 0.4, 0.6, 0.4, 0.4, 0.4, 0.6, 0.4, 0.4, 0.4], adsr: { attack: 0.2, decay: 0.3, sustain: 0.5, release: 0.5 } },
        { name: 'Bass', type: 'sine', steps: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false], pitch: [48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48], volume: [0.4, 0.4, 0.5, 0.4, 0.4, 0.4, 0.5, 0.4, 0.4, 0.4, 0.5, 0.4, 0.4, 0.4, 0.5, 0.4], adsr: { attack: 0.1, decay: 0.2, sustain: 0.4, release: 0.3 } },
        { name: 'Lead', type: 'sine', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [72, 76, 79, 84, 88, 91, 96, 100, 103, 108, 112, 115, 120, 124, 127, 132], volume: [0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3], adsr: { attack: 0.8, decay: 0.8, sustain: 1.0, release: 1.0 } },
        { name: 'Perc', type: 'auto', steps: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5], adsr: { attack: 0.05, decay: 0.2, sustain: 0.1, release: 0.2 } }
      ]
    }
  },
  {
    name: "Deep Sea Echo",
    description: "Submerged, pressure-heavy textures with long, dark reverberations.",
    icon: Waves,
    settings: {
      baseFreq: 41.2, freqRange: 164.81, freqMod: 50, ampMod: 0.5, cutoffMod: 400, qMod: 2,
      scanSpeed: 0.2, scanScale: 2.0, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.cos(t*0.1) * w/4", formulaY: "h/2 + Math.sin(t*0.1) * h/4",
      activePreset: 2, enabledVoices: new Array(16).fill(true), isSequencerEnabled: false, bpm: 40,
      scaleName: 'Minor' as const, rootNoteIndex: 4, isEvolving: true, mutationAmount: 0.02,
      sequenceLength: 32, quantizeAmount: 1.0, characterEffect: 'howl' as const,
      movementEffect: 'vortex' as const, diffusionEffect: 'space' as const, textureEffect: 'filter' as const,
      characterParams: { drive: 0.3, frequency: 0.3, resonance: 0.4 },
      movementParams: { rate: 0.15, depth: 0.3, feedback: 0.35 },
      diffusionParams: { size: 1.0, decay: 0.95, brightness: 0.3, mix: 0.9, predelay: 0.5 },
      textureParams: { cutoff: 0.075, resonance: 0.4, mode: 0.0 },
      adsr: { attack: 2.0, decay: 1.0, sustain: 0.8, release: 4.0 }
    }
  },
  {
    name: "Solar Flare",
    description: "Intense, radiating heat with aggressive harmonic distortion.",
    icon: Zap,
    settings: {
      baseFreq: 110, freqRange: 880, freqMod: 500, ampMod: 1.0, cutoffMod: 8000, qMod: 8,
      scanSpeed: 3.0, scanScale: 0.5, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.tan(t) * 10", formulaY: "h/2 + Math.sin(t*10) * h/2",
      activePreset: 0, enabledVoices: [true, false, true, false, true, false, true, false, true, false, true, false, true, false, true, false],
      isSequencerEnabled: true, bpm: 140, scaleName: 'Pentatonic Minor' as const, rootNoteIndex: 9,
      isEvolving: false, mutationAmount: 0.3, sequenceLength: 16, quantizeAmount: 1.0,
      characterEffect: 'drive' as const, movementEffect: 'tremolo' as const, diffusionEffect: 'cascade' as const, textureEffect: 'squash' as const,
      characterParams: { drive: 0.35, tone: 0.7, mix: 0.5 },
      movementParams: { rate: 0.6, depth: 0.5 },
      diffusionParams: { time: 0.2, feedback: 0.25, tone: 0.8 },
      textureParams: { threshold: 0.6, ratio: 0.5, attack: 0.01, release: 0.15 },
      adsr: { attack: 0.08, decay: 0.15, sustain: 0.3, release: 0.2 }
    }
  },
  {
    name: "Crystal Lattice",
    description: "Pure, geometric tones with precise, mathematical reflections.",
    icon: Layers,
    settings: {
      baseFreq: 880, freqRange: 1760, freqMod: 100, ampMod: 0.8, cutoffMod: 10000, qMod: 10,
      scanSpeed: 0.5, scanScale: 1.0, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "((i*w/n) + t*100) % w", formulaY: "((i*h/n) + t*50) % h",
      activePreset: 1, enabledVoices: new Array(16).fill(true), isSequencerEnabled: true, bpm: 120,
      scaleName: 'Major' as const, rootNoteIndex: 0, isEvolving: false, mutationAmount: 0.05,
      sequenceLength: 16, quantizeAmount: 1.0, characterEffect: 'sweeten' as const,
      movementEffect: 'doubler' as const, diffusionEffect: 'echo' as const, textureEffect: 'none' as const,
      characterParams: { compression: 0.4, warmth: 0.2, bass: 0.1 },
      movementParams: { delay: 0.2, mix: 0.3, detune: 0.1 },
      diffusionParams: { time: 0.4, feedback: 0.3, tone: 0.8, modulation: 0.2 },
      textureParams: {},
      adsr: { attack: 0.05, decay: 0.2, sustain: 0.1, release: 0.2 }
    }
  },
  {
    name: "Ghost Machine",
    description: "Haunting, mechanical whispers from a forgotten era.",
    icon: Activity,
    settings: {
      baseFreq: 220, freqRange: 440, freqMod: 150, ampMod: 0.75, cutoffMod: 2000, qMod: 5,
      scanSpeed: 0.4, scanScale: 1.5, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t*0.5) * w/3", formulaY: "h/2 + Math.cos(t*0.7) * h/3",
      activePreset: 4, enabledVoices: [true, true, false, false, true, true, false, false, true, true, false, false, true, true, false, false],
      isSequencerEnabled: true, bpm: 75, scaleName: 'Minor' as const, rootNoteIndex: 2,
      isEvolving: true, mutationAmount: 0.1, sequenceLength: 32, quantizeAmount: 0.5,
      characterEffect: 'sweeten' as const, movementEffect: 'vibrato' as const, diffusionEffect: 'reverse' as const, textureEffect: 'cassette' as const,
      characterParams: { compression: 0.5, warmth: 0.4, bass: 0.3 },
      movementParams: { rate: 0.3, depth: 0.35 },
      diffusionParams: { time: 0.6, mix: 0.6 },
      textureParams: { bandwidth: 0.4, noise: 0.15, wow: 0.3 },
      adsr: { attack: 0.5, decay: 0.5, sustain: 0.3, release: 1.0 }
    }
  },
  {
    name: "Emerald Forest",
    description: "Lush, organic growth patterns with shimmering canopy light.",
    icon: Wind,
    settings: {
      baseFreq: 329.63, freqRange: 659.25, freqMod: 120, ampMod: 0.9, cutoffMod: 3000, qMod: 5,
      scanSpeed: 0.6, scanScale: 1.3, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t + i*0.5) * w/4", formulaY: "h/2 + Math.cos(t*0.8 + i*0.3) * h/4",
      activePreset: 2, enabledVoices: new Array(16).fill(true), isSequencerEnabled: false, bpm: 80,
      scaleName: 'Lydian' as const, rootNoteIndex: 5, isEvolving: true, mutationAmount: 0.08,
      sequenceLength: 32, quantizeAmount: 1.0, characterEffect: 'sweeten' as const,
      movementEffect: 'phaser' as const, diffusionEffect: 'space' as const, textureEffect: 'filter' as const,
      characterParams: { compression: 0.4, warmth: 0.6, bass: 0.5 },
      movementParams: { rate: 0.3, depth: 0.5, feedback: 0.4 },
      diffusionParams: { size: 0.8, decay: 0.85, brightness: 0.55, mix: 0.75, predelay: 0.35 },
      textureParams: { cutoff: 0.4, resonance: 0.25, mode: 0.0 },
      adsr: { attack: 1.0, decay: 0.8, sustain: 0.6, release: 2.0 }
    }
  },
  {
    name: "Crimson Tide",
    description: "Powerful, surging low-end with rhythmic wave-like motion.",
    icon: Waves,
    settings: {
      baseFreq: 55, freqRange: 110, freqMod: 200, ampMod: 0.75, cutoffMod: 1200, qMod: 6,
      scanSpeed: 1.2, scanScale: 0.9, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "(t * 100) % w", formulaY: "h/2 + Math.sin(t*2) * h/3",
      activePreset: 0, enabledVoices: [true, true, true, true, false, false, false, false, true, true, true, true, false, false, false, false],
      isSequencerEnabled: true, bpm: 110, scaleName: 'Phrygian' as const, rootNoteIndex: 0,
      isEvolving: false, mutationAmount: 0.15, sequenceLength: 16, quantizeAmount: 1.0,
      characterEffect: 'drive' as const, movementEffect: 'tremolo' as const, diffusionEffect: 'cascade' as const, textureEffect: 'squash' as const,
      characterParams: { drive: 0.25, tone: 0.5, mix: 0.45 },
      movementParams: { rate: 0.4, depth: 0.5 },
      diffusionParams: { time: 0.35, feedback: 0.25, tone: 0.5 },
      textureParams: { threshold: 0.5, ratio: 0.6, attack: 0.02, release: 0.3 },
      adsr: { attack: 0.1, decay: 0.3, sustain: 0.5, release: 0.4 }
    }
  },
  {
    name: "Stardust Memory",
    description: "Flickering, distant light patterns with cosmic delay trails.",
    icon: Sparkles,
    settings: {
      baseFreq: 1320, freqRange: 2640, freqMod: 50, ampMod: 0.7, cutoffMod: 12000, qMod: 10,
      scanSpeed: 0.3, scanScale: 1.8, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "Math.random() * w", formulaY: "Math.random() * h",
      activePreset: 5, enabledVoices: [true, false, false, true, false, true, true, false, true, false, false, true, false, true, true, false],
      isSequencerEnabled: true, bpm: 60, scaleName: 'Mixolydian' as const, rootNoteIndex: 7,
      isEvolving: true, mutationAmount: 0.2, sequenceLength: 64, quantizeAmount: 0.2,
      characterEffect: 'sweeten' as const, movementEffect: 'vibrato' as const, diffusionEffect: 'collage' as const, textureEffect: 'filter' as const,
      characterParams: { compression: 0.3, warmth: 0.4, bass: 0.2 },
      movementParams: { rate: 0.5, depth: 0.5 },
      diffusionParams: { density: 0.7, spread: 0.8, mix: 0.8 },
      textureParams: { cutoff: 0.175, resonance: 0.15, mode: 0.0 },
      adsr: { attack: 0.08, decay: 0.15, sustain: 0.2, release: 0.6 }
    }
  },
  {
    name: "Binary Sunset",
    description: "Warm, nostalgic digital landscape with evolving horizons.",
    icon: Music,
    settings: {
      baseFreq: 164.81, freqRange: 329.63, freqMod: 180, ampMod: 0.8, cutoffMod: 2500, qMod: 5,
      scanSpeed: 0.7, scanScale: 1.1, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "(t * 50) % w", formulaY: "h/2 + Math.cos(t*0.5) * h/4",
      activePreset: 0, enabledVoices: new Array(16).fill(true), isSequencerEnabled: true, bpm: 95,
      scaleName: 'Major' as const, rootNoteIndex: 4, isEvolving: true, mutationAmount: 0.05,
      sequenceLength: 32, quantizeAmount: 1.0, characterEffect: 'sweeten' as const,
      movementEffect: 'doubler' as const, diffusionEffect: 'reels' as const, textureEffect: 'cassette' as const,
      characterParams: { compression: 0.5, warmth: 0.6, bass: 0.5 },
      movementParams: { delay: 0.3, mix: 0.4, detune: 0.2 },
      diffusionParams: { time: 0.5, feedback: 0.3, wow: 0.25, tone: 0.55 },
      textureParams: { bandwidth: 0.5, noise: 0.12, wow: 0.25 },
      adsr: { attack: 0.5, decay: 0.4, sustain: 0.6, release: 1.0 }
    }
  },
  {
    name: "Arctic Wind",
    description: "Cold, whistling textures with icy, crystalline reflections.",
    icon: Wind,
    settings: {
      baseFreq: 660, freqRange: 1320, freqMod: 300, ampMod: 0.7, cutoffMod: 6000, qMod: 5,
      scanSpeed: 1.5, scanScale: 1.4, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t*2) * w/2", formulaY: "h/2 + Math.cos(t*3) * h/2",
      activePreset: 3, enabledVoices: [true, true, true, true, true, true, true, true, false, false, false, false, false, false, false, false],
      isSequencerEnabled: false, bpm: 120, scaleName: 'Aeolian' as const, rootNoteIndex: 0,
      isEvolving: true, mutationAmount: 0.12, sequenceLength: 32, quantizeAmount: 1.0,
      characterEffect: 'howl' as const, movementEffect: 'vortex' as const, diffusionEffect: 'space' as const, textureEffect: 'filter' as const,
      characterParams: { drive: 0.2, frequency: 0.6, resonance: 0.3 },
      movementParams: { rate: 0.3, depth: 0.4, feedback: 0.3 },
      diffusionParams: { size: 0.9, decay: 0.8, brightness: 0.7, mix: 0.85, predelay: 0.2 },
      textureParams: { cutoff: 0.3, resonance: 0.2, mode: 0.0 },
      adsr: { attack: 1.5, decay: 1.0, sustain: 0.7, release: 3.0 }
    }
  },
  {
    name: "Volcanic Ash",
    description: "Gritty, dark textures with explosive rhythmic bursts.",
    icon: Activity,
    settings: {
      baseFreq: 82.41, freqRange: 164.81, freqMod: 200, ampMod: 0.7, cutoffMod: 1500, qMod: 5,
      scanSpeed: 2.5, scanScale: 0.7, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "Math.random() * 50", formulaY: "(t * 1000) % h",
      activePreset: 0, enabledVoices: [true, false, true, false, true, false, true, false, true, false, true, false, true, false, true, false],
      isSequencerEnabled: true, bpm: 150, scaleName: 'Locrian' as const, rootNoteIndex: 1,
      isEvolving: false, mutationAmount: 0.25, sequenceLength: 16, quantizeAmount: 1.0,
      characterEffect: 'drive' as const, movementEffect: 'tremolo' as const, diffusionEffect: 'cascade' as const, textureEffect: 'filter' as const,
      characterParams: { drive: 0.3, tone: 0.45, mix: 0.5 },
      movementParams: { rate: 0.6, depth: 0.5 },
      diffusionParams: { time: 0.2, feedback: 0.2, tone: 0.4 },
      textureParams: { cutoff: 0.35, resonance: 0.2, mode: 0.0 },
      adsr: { attack: 0.1, decay: 0.2, sustain: 0.3, release: 0.3 }
    }
  },
  {
    name: "Digital Rain",
    description: "Cascading, rhythmic pulses inspired by vertical data streams.",
    icon: Cloud,
    settings: {
      baseFreq: 440, freqRange: 880, freqMod: 250, ampMod: 0.7, cutoffMod: 4500, qMod: 5,
      scanSpeed: 1.8, scanScale: 0.6, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "(i * w / n)", formulaY: "(t * 800 + i * 50) % h",
      activePreset: 0, enabledVoices: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true],
      isSequencerEnabled: true, bpm: 135, scaleName: 'Minor' as const, rootNoteIndex: 0,
      isEvolving: false, mutationAmount: 0.1, sequenceLength: 16, quantizeAmount: 1.0,
      characterEffect: 'sweeten' as const, movementEffect: 'tremolo' as const, diffusionEffect: 'echo' as const, textureEffect: 'filter' as const,
      characterParams: { compression: 0.4, warmth: 0.3, bass: 0.4 },
      movementParams: { rate: 0.5, depth: 0.45 },
      diffusionParams: { time: 0.3, feedback: 0.3, tone: 0.6, modulation: 0.3 },
      textureParams: { cutoff: 0.075, resonance: 0.15, mode: 0.0 },
      adsr: { attack: 0.06, decay: 0.15, sustain: 0.3, release: 0.2 }
    }
  },
  {
    name: "Prism Shard",
    description: "Multi-faceted, bright harmonic reflections with rapid shifts.",
    icon: Target,
    settings: {
      baseFreq: 1760, freqRange: 3520, freqMod: 150, ampMod: 0.9, cutoffMod: 15000, qMod: 10,
      scanSpeed: 0.9, scanScale: 0.4, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t*5 + i) * w/3", formulaY: "h/2 + Math.cos(t*4 + i) * h/3",
      activePreset: 6, enabledVoices: [true, false, true, false, true, false, true, false, true, false, true, false, true, false, true, false],
      isSequencerEnabled: true, bpm: 160, scaleName: 'Major' as const, rootNoteIndex: 0,
      isEvolving: true, mutationAmount: 0.15, sequenceLength: 32, quantizeAmount: 1.0,
      characterEffect: 'none' as const, movementEffect: 'vibrato' as const, diffusionEffect: 'collage' as const, textureEffect: 'none' as const,
      characterParams: {},
      movementParams: { rate: 0.7, depth: 0.8 },
      diffusionParams: { density: 0.5, spread: 0.6, mix: 0.7 },
      textureParams: {},
      adsr: { attack: 0.02, decay: 0.1, sustain: 0.1, release: 0.2 }
    }
  },
  {
    name: "Gravity Well",
    description: "Dense, collapsing low-end that pulls surrounding frequencies in.",
    icon: Circle,
    settings: {
      baseFreq: 30.87, freqRange: 123.47, freqMod: 80, ampMod: 0.6, cutoffMod: 300, qMod: 4,
      scanSpeed: 0.1, scanScale: 2.5, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.cos(t*0.05) * w/10", formulaY: "h/2 + Math.sin(t*0.05) * h/10",
      activePreset: 2, enabledVoices: new Array(16).fill(true), isSequencerEnabled: false, bpm: 30,
      scaleName: 'Minor' as const, rootNoteIndex: 11, isEvolving: true, mutationAmount: 0.01,
      sequenceLength: 32, quantizeAmount: 1.0, characterEffect: 'howl' as const,
      movementEffect: 'vortex' as const, diffusionEffect: 'space' as const, textureEffect: 'filter' as const,
      characterParams: { drive: 0.3, frequency: 0.2, resonance: 0.4 },
      movementParams: { rate: 0.1, depth: 0.2, feedback: 0.3 },
      diffusionParams: { size: 1.0, decay: 1.0, brightness: 0.2, mix: 0.95, predelay: 0.6 },
      textureParams: { cutoff: 0.475, resonance: 0.5, mode: 0.0 },
      adsr: { attack: 5.0, decay: 2.0, sustain: 0.9, release: 8.0 }
    }
  },
  {
    name: "Plasma Storm",
    description: "Highly energetic, unstable electrical discharges with rapid modulation.",
    icon: Zap,
    settings: {
      baseFreq: 220, freqRange: 1760, freqMod: 300, ampMod: 0.7, cutoffMod: 9000, qMod: 5,
      scanSpeed: 4.0, scanScale: 0.3, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "Math.random() * w", formulaY: "(t * 2000) % h",
      activePreset: 0, enabledVoices: [true, true, false, true, true, false, true, true, false, true, true, false, true, true, false, true],
      isSequencerEnabled: true, bpm: 180, scaleName: 'Diminished' as const, rootNoteIndex: 0,
      isEvolving: false, mutationAmount: 0.4, sequenceLength: 16, quantizeAmount: 1.0,
      characterEffect: 'drive' as const, movementEffect: 'tremolo' as const, diffusionEffect: 'reverse' as const, textureEffect: 'filter' as const,
      characterParams: { drive: 0.35, tone: 0.6, mix: 0.5 },
      movementParams: { rate: 0.7, depth: 0.5 },
      diffusionParams: { time: 0.4, mix: 0.5 },
      textureParams: { cutoff: 0.275, resonance: 0.15, mode: 0.0 },
      adsr: { attack: 0.06, decay: 0.15, sustain: 0.25, release: 0.15 }
    }
  },
  {
    name: "Ancient Echoes",
    description: "Dusty, resonant textures reminiscent of stone chambers and old spirits.",
    icon: BookOpen,
    settings: {
      baseFreq: 110, freqRange: 220, freqMod: 100, ampMod: 0.7, cutoffMod: 1000, qMod: 5,
      scanSpeed: 0.3, scanScale: 1.6, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t*0.2) * w/4", formulaY: "h/2 + Math.cos(t*0.3) * h/4",
      activePreset: 4, enabledVoices: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false],
      isSequencerEnabled: true, bpm: 50, scaleName: 'Dorian' as const, rootNoteIndex: 9,
      isEvolving: true, mutationAmount: 0.05, sequenceLength: 32, quantizeAmount: 0.8,
      characterEffect: 'howl' as const, movementEffect: 'phaser' as const, diffusionEffect: 'space' as const, textureEffect: 'cassette' as const,
      characterParams: { drive: 0.2, frequency: 0.4, resonance: 0.3 },
      movementParams: { rate: 0.15, depth: 0.25, feedback: 0.3 },
      diffusionParams: { size: 0.95, decay: 0.9, brightness: 0.4, mix: 0.85, predelay: 0.5 },
      textureParams: { bandwidth: 0.45, noise: 0.1, wow: 0.3 },
      adsr: { attack: 1.5, decay: 1.0, sustain: 0.5, release: 2.5 }
    }
  },
  {
    name: "Cybernetic Dreams",
    description: "Glitched, evolving digital consciousness with rhythmic logic.",
    icon: Cpu,
    settings: {
      baseFreq: 440, freqRange: 880, freqMod: 300, ampMod: 0.7, cutoffMod: 5500, qMod: 5,
      scanSpeed: 1.4, scanScale: 0.8, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "(t * 400) % w", formulaY: "(Math.floor(t * 10) % 10) * h / 10",
      activePreset: 0, enabledVoices: [true, false, true, true, false, true, true, false, true, true, false, true, true, false, true, true],
      isSequencerEnabled: true, bpm: 124, scaleName: 'Minor' as const, rootNoteIndex: 0,
      isEvolving: true, mutationAmount: 0.2, sequenceLength: 16, quantizeAmount: 1.0,
      characterEffect: 'sweeten' as const, movementEffect: 'vortex' as const, diffusionEffect: 'cascade' as const, textureEffect: 'filter' as const,
      characterParams: { compression: 0.5, warmth: 0.35, bass: 0.4 },
      movementParams: { rate: 0.4, depth: 0.4, feedback: 0.3 },
      diffusionParams: { time: 0.25, feedback: 0.3, tone: 0.6 },
      textureParams: { cutoff: 0.075, resonance: 0.15, mode: 0.0 },
      adsr: { attack: 0.06, decay: 0.15, sustain: 0.4, release: 0.3 }
    }
  },
  {
    name: "Golden Hour",
    description: "Warm, saturated ambient glow with gentle harmonic movement.",
    icon: Clock,
    settings: {
      baseFreq: 220, freqRange: 440, freqMod: 80, ampMod: 0.9, cutoffMod: 2200, qMod: 4,
      scanSpeed: 0.4, scanScale: 1.2, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t*0.3) * w/5", formulaY: "h/2 + Math.cos(t*0.4) * h/5",
      activePreset: 2, enabledVoices: new Array(16).fill(true), isSequencerEnabled: false, bpm: 70,
      scaleName: 'Major' as const, rootNoteIndex: 7, isEvolving: true, mutationAmount: 0.04,
      sequenceLength: 32, quantizeAmount: 1.0, characterEffect: 'sweeten' as const,
      movementEffect: 'doubler' as const, diffusionEffect: 'reels' as const, textureEffect: 'filter' as const,
      characterParams: { compression: 0.7, warmth: 0.8, bass: 0.6 },
      movementParams: { delay: 0.3, mix: 0.35, detune: 0.2 },
      diffusionParams: { time: 0.55, feedback: 0.25, wow: 0.2, tone: 0.6 },
      textureParams: { cutoff: 0.45, resonance: 0.2, mode: 0.0 },
      adsr: { attack: 1.2, decay: 0.6, sustain: 0.7, release: 1.8 }
    }
  },
  {
    name: "Void Walker",
    description: "Empty, vast spaces with occasional rhythmic anomalies.",
    icon: Eye,
    settings: {
      baseFreq: 27.5, freqRange: 55, freqMod: 30, ampMod: 0.4, cutoffMod: 200, qMod: 2,
      scanSpeed: 0.05, scanScale: 3.0, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.cos(t*0.02) * w/2", formulaY: "h/2 + Math.sin(t*0.02) * h/2",
      activePreset: 2, enabledVoices: [true, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false],
      isSequencerEnabled: false, bpm: 20, scaleName: 'Minor' as const, rootNoteIndex: 9,
      isEvolving: true, mutationAmount: 0.01, sequenceLength: 64, quantizeAmount: 1.0,
      characterEffect: 'howl' as const, movementEffect: 'none' as const, diffusionEffect: 'space' as const, textureEffect: 'filter' as const,
      characterParams: { drive: 0.25, frequency: 0.15, resonance: 0.35 },
      movementParams: {},
      diffusionParams: { size: 1.0, decay: 1.0, brightness: 0.15, mix: 0.9, predelay: 0.7 },
      textureParams: { cutoff: 0.3, resonance: 0.1, mode: 0.0 },
      adsr: { attack: 10.0, decay: 5.0, sustain: 0.8, release: 15.0 }
    }
  },
  {
    name: "Supernova",
    description: "Blinding, explosive harmonic expansion with massive trails.",
    icon: Sparkles,
    settings: {
      baseFreq: 440, freqRange: 3520, freqMod: 400, ampMod: 0.7, cutoffMod: 12000, qMod: 5,
      scanSpeed: 5.0, scanScale: 0.2, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.tan(t*2) * 5", formulaY: "h/2 + Math.tan(t*3) * 5",
      activePreset: 0, enabledVoices: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true],
      isSequencerEnabled: true, bpm: 170, scaleName: 'Major' as const, rootNoteIndex: 0,
      isEvolving: false, mutationAmount: 0.5, sequenceLength: 16, quantizeAmount: 1.0,
      characterEffect: 'drive' as const, movementEffect: 'vibrato' as const, diffusionEffect: 'space' as const, textureEffect: 'filter' as const,
      characterParams: { drive: 0.35, tone: 0.65, mix: 0.5 },
      movementParams: { rate: 0.6, depth: 0.5 },
      diffusionParams: { size: 0.8, decay: 0.85, brightness: 0.7, mix: 0.8, predelay: 0.1 },
      textureParams: { cutoff: 0.275, resonance: 0.15, mode: 0.0 },
      adsr: { attack: 0.06, decay: 0.2, sustain: 0.4, release: 0.2 }
    }
  },
  {
    name: "Bioluminescence",
    description: "Soft, pulsing organic light patterns with gentle rhythmic flow.",
    icon: Activity,
    settings: {
      baseFreq: 523.25, freqRange: 1046.5, freqMod: 150, ampMod: 1.1, cutoffMod: 3500, qMod: 10,
      scanSpeed: 0.5, scanScale: 1.1, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t + i*0.4) * w/6", formulaY: "h/2 + Math.cos(t*0.6 + i*0.2) * h/6",
      activePreset: 2, enabledVoices: [true, true, true, true, false, false, false, false, true, true, true, true, false, false, false, false],
      isSequencerEnabled: true, bpm: 85, scaleName: 'Lydian' as const, rootNoteIndex: 0,
      isEvolving: true, mutationAmount: 0.06, sequenceLength: 32, quantizeAmount: 1.0,
      characterEffect: 'sweeten' as const, movementEffect: 'phaser' as const, diffusionEffect: 'space' as const, textureEffect: 'filter' as const,
      characterParams: { compression: 0.35, warmth: 0.4, bass: 0.3 },
      movementParams: { rate: 0.35, depth: 0.45, feedback: 0.3 },
      diffusionParams: { size: 0.85, decay: 0.9, brightness: 0.6, mix: 0.8, predelay: 0.3 },
      textureParams: { cutoff: 0.3, resonance: 0.15, mode: 0.0 },
      adsr: { attack: 0.8, decay: 0.6, sustain: 0.5, release: 1.5 }
    }
  },
  {
    name: "Moonlit Garden",
    description: "Gentle, luminous tones drifting through a peaceful night garden.",
    icon: Sparkles,
    settings: {
      baseFreq: 261.63, freqRange: 523.25, freqMod: 80, ampMod: 0.7, cutoffMod: 2500, qMod: 4,
      scanSpeed: 0.35, scanScale: 1.3, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t*0.3 + i*0.4) * w/4", formulaY: "h/2 + Math.cos(t*0.2 + i*0.3) * h/4",
      activePreset: 2, enabledVoices: new Array(16).fill(true), isSequencerEnabled: false, bpm: 65,
      scaleName: 'Lydian' as const, rootNoteIndex: 5, isEvolving: true, mutationAmount: 0.04,
      sequenceLength: 32, quantizeAmount: 1.0,
      characterEffect: 'sweeten' as const, movementEffect: 'vibrato' as const,
      diffusionEffect: 'space' as const, textureEffect: 'filter' as const,
      characterParams: { compression: 0.5, warmth: 0.7, bass: 0.6 },
      movementParams: { rate: 0.15, depth: 0.35 },
      diffusionParams: { size: 0.9, decay: 0.92, brightness: 0.55, mix: 0.85, predelay: 0.4 },
      textureParams: { cutoff: 0.3, resonance: 0.15, mode: 0.0 },
      adsr: { attack: 1.5, decay: 0.8, sustain: 0.7, release: 2.5 }
    },
    droneSettings: {
      isDroneEnabled: true, isDroneSequencerEnabled: false,
      droneMasterVolume: 0.35, droneFilterCutoff: 1200, droneFilterResonance: 2,
      droneVoices: [
        { type: 'sine', freq: 130.81, volume: 0.5, detune: 2, pan: -0.4, adsr: { attack: 2.0, decay: 1.0, sustain: 0.8, release: 3.0 } },
        { type: 'sine', freq: 196.0, volume: 0.4, detune: -2, pan: 0.4, adsr: { attack: 2.5, decay: 1.5, sustain: 0.7, release: 3.5 } },
        { type: 'sine', freq: 261.63, volume: 0.3, detune: 3, pan: -0.2, adsr: { attack: 3.0, decay: 2.0, sustain: 0.6, release: 4.0 } },
        { type: 'triangle', freq: 392.0, volume: 0.2, detune: -1, pan: 0.2, adsr: { attack: 3.5, decay: 2.5, sustain: 0.5, release: 4.5 } }
      ],
      droneSequencerBpm: 65, droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Sub', type: 'sine', steps: new Array(16).fill(false), pitch: new Array(16).fill(36), volume: new Array(16).fill(0.3), adsr: { attack: 0.5, decay: 0.3, sustain: 0.5, release: 1.0 } },
        { name: 'Bass', type: 'sine', steps: new Array(16).fill(false), pitch: new Array(16).fill(48), volume: new Array(16).fill(0.3), adsr: { attack: 0.3, decay: 0.2, sustain: 0.4, release: 0.5 } },
        { name: 'Pad', type: 'sine', steps: new Array(16).fill(false), pitch: new Array(16).fill(60), volume: new Array(16).fill(0.2), adsr: { attack: 1.0, decay: 0.5, sustain: 0.8, release: 1.5 } },
        { name: 'Perc', type: 'auto', steps: new Array(16).fill(false), pitch: new Array(16).fill(36), volume: new Array(16).fill(0.1), adsr: { attack: 0.05, decay: 0.1, sustain: 0.1, release: 0.2 } }
      ]
    }
  },
  {
    name: "Silk Threads",
    description: "Warm, woven textures with vintage tape character and gentle motion.",
    icon: Music,
    settings: {
      baseFreq: 196.0, freqRange: 392.0, freqMod: 100, ampMod: 0.8, cutoffMod: 2000, qMod: 3,
      scanSpeed: 0.45, scanScale: 1.15, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t*0.4 + i*0.3) * w/5", formulaY: "h/2 + Math.cos(t*0.5 + i*0.25) * h/5",
      activePreset: 2, enabledVoices: new Array(16).fill(true), isSequencerEnabled: false, bpm: 72,
      scaleName: 'Major' as const, rootNoteIndex: 7, isEvolving: true, mutationAmount: 0.05,
      sequenceLength: 32, quantizeAmount: 1.0,
      characterEffect: 'sweeten' as const, movementEffect: 'phaser' as const,
      diffusionEffect: 'reels' as const, textureEffect: 'cassette' as const,
      characterParams: { compression: 0.6, warmth: 0.8, bass: 0.5 },
      movementParams: { rate: 0.2, depth: 0.4, feedback: 0.3 },
      diffusionParams: { time: 0.5, feedback: 0.45, wow: 0.35, tone: 0.6 },
      textureParams: { bandwidth: 0.55, noise: 0.2, wow: 0.3 },
      adsr: { attack: 1.0, decay: 0.6, sustain: 0.7, release: 2.0 }
    }
  },
  {
    name: "Aurora Borealis",
    description: "Shimmering, wide-stereo harmonic waves dancing across the sky.",
    icon: Sparkles,
    settings: {
      baseFreq: 329.63, freqRange: 659.25, freqMod: 120, ampMod: 0.9, cutoffMod: 3500, qMod: 6,
      scanSpeed: 0.3, scanScale: 1.4, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t*0.2 + i*0.6) * w/3", formulaY: "h/2 + Math.cos(t*0.15 + i*0.5) * h/3",
      activePreset: 6, enabledVoices: new Array(16).fill(true), isSequencerEnabled: false, bpm: 55,
      scaleName: 'Pentatonic Major' as const, rootNoteIndex: 0, isEvolving: true, mutationAmount: 0.06,
      sequenceLength: 32, quantizeAmount: 1.0,
      characterEffect: 'sweeten' as const, movementEffect: 'doubler' as const,
      diffusionEffect: 'space' as const, textureEffect: 'filter' as const,
      characterParams: { compression: 0.4, warmth: 0.5, bass: 0.4 },
      movementParams: { delay: 0.4, mix: 0.5, detune: 0.35 },
      diffusionParams: { size: 0.95, decay: 0.9, brightness: 0.65, mix: 0.9, predelay: 0.35 },
      textureParams: { cutoff: 0.25, resonance: 0.1, mode: 0.0 },
      adsr: { attack: 2.0, decay: 1.0, sustain: 0.75, release: 3.5 }
    }
  },
  {
    name: "Glass Cathedral",
    description: "Pure, crystalline tones resonating in vast reverberant space.",
    icon: Layers,
    settings: {
      baseFreq: 440.0, freqRange: 880.0, freqMod: 60, ampMod: 0.6, cutoffMod: 4000, qMod: 8,
      scanSpeed: 0.25, scanScale: 1.5, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.cos(t*0.15 + i*0.5) * w/4", formulaY: "h/2 + Math.sin(t*0.1 + i*0.4) * h/4",
      activePreset: 2, enabledVoices: [true, true, true, true, false, false, false, false, true, true, true, true, false, false, false, false],
      isSequencerEnabled: false, bpm: 50,
      scaleName: 'Lydian' as const, rootNoteIndex: 0, isEvolving: true, mutationAmount: 0.03,
      sequenceLength: 32, quantizeAmount: 1.0,
      characterEffect: 'none' as const, movementEffect: 'vibrato' as const,
      diffusionEffect: 'space' as const, textureEffect: 'none' as const,
      characterParams: {},
      movementParams: { rate: 0.1, depth: 0.25 },
      diffusionParams: { size: 1.0, decay: 0.95, brightness: 0.5, mix: 0.9, predelay: 0.5 },
      textureParams: {},
      adsr: { attack: 2.5, decay: 1.5, sustain: 0.8, release: 4.0 }
    }
  },
  {
    name: "Velvet Dusk",
    description: "Rich, warm tones fading into a soft twilight glow.",
    icon: Clock,
    settings: {
      baseFreq: 146.83, freqRange: 293.66, freqMod: 90, ampMod: 0.55, cutoffMod: 1800, qMod: 4,
      scanSpeed: 0.4, scanScale: 1.2, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t*0.35 + i*0.35) * w/4", formulaY: "h/2 + Math.cos(t*0.25 + i*0.3) * h/4",
      activePreset: 2, enabledVoices: new Array(16).fill(true), isSequencerEnabled: false, bpm: 68,
      scaleName: 'Dorian' as const, rootNoteIndex: 2, isEvolving: true, mutationAmount: 0.05,
      sequenceLength: 32, quantizeAmount: 1.0,
      characterEffect: 'sweeten' as const, movementEffect: 'tremolo' as const,
      diffusionEffect: 'reels' as const, textureEffect: 'filter' as const,
      characterParams: { compression: 0.4, warmth: 0.6, bass: 0.55 },
      movementParams: { rate: 0.15, depth: 0.25 },
      diffusionParams: { time: 0.45, feedback: 0.25, wow: 0.2, tone: 0.6 },
      textureParams: { cutoff: 0.45, resonance: 0.15, mode: 0.0 },
      adsr: { attack: 1.5, decay: 0.8, sustain: 0.6, release: 2.5 }
    }
  },
  {
    name: "Cloud Nine",
    description: "Weightless, floating pads with endless reverb and gentle shimmer.",
    icon: Cloud,
    settings: {
      baseFreq: 293.66, freqRange: 587.33, freqMod: 70, ampMod: 0.65, cutoffMod: 2800, qMod: 3,
      scanSpeed: 0.2, scanScale: 1.6, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t*0.1 + i*0.5) * w/3", formulaY: "h/2 + Math.cos(t*0.08 + i*0.4) * h/3",
      activePreset: 2, enabledVoices: new Array(16).fill(true), isSequencerEnabled: false, bpm: 48,
      scaleName: 'Pentatonic Major' as const, rootNoteIndex: 0, isEvolving: true, mutationAmount: 0.03,
      sequenceLength: 32, quantizeAmount: 1.0,
      characterEffect: 'sweeten' as const, movementEffect: 'phaser' as const,
      diffusionEffect: 'space' as const, textureEffect: 'filter' as const,
      characterParams: { compression: 0.55, warmth: 0.65, bass: 0.5 },
      movementParams: { rate: 0.1, depth: 0.3, feedback: 0.25 },
      diffusionParams: { size: 1.0, decay: 0.95, brightness: 0.5, mix: 0.92, predelay: 0.5 },
      textureParams: { cutoff: 0.2, resonance: 0.1, mode: 0.0 },
      adsr: { attack: 3.0, decay: 1.5, sustain: 0.8, release: 5.0 }
    }
  },
  {
    name: "Dewdrop Morning",
    description: "Fresh, bright plucks and gentle pads welcoming a new day.",
    icon: Wind,
    settings: {
      baseFreq: 392.0, freqRange: 784.0, freqMod: 100, ampMod: 0.8, cutoffMod: 3200, qMod: 5,
      scanSpeed: 0.5, scanScale: 1.1, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t*0.5 + i*0.4) * w/5", formulaY: "h/2 + Math.cos(t*0.4 + i*0.35) * h/5",
      activePreset: 2, enabledVoices: new Array(16).fill(true), isSequencerEnabled: true, bpm: 82,
      scaleName: 'Major' as const, rootNoteIndex: 0, isEvolving: true, mutationAmount: 0.04,
      sequenceLength: 32, quantizeAmount: 1.0,
      characterEffect: 'sweeten' as const, movementEffect: 'vibrato' as const,
      diffusionEffect: 'echo' as const, textureEffect: 'filter' as const,
      characterParams: { compression: 0.4, warmth: 0.3, bass: 0.3 },
      movementParams: { rate: 0.35, depth: 0.3 },
      diffusionParams: { time: 0.35, feedback: 0.35, tone: 0.75, modulation: 0.25 },
      textureParams: { cutoff: 0.45, resonance: 0.15, mode: 0.0 },
      adsr: { attack: 0.3, decay: 0.4, sustain: 0.5, release: 1.0 }
    },
    droneSettings: {
      isDroneEnabled: true, isDroneSequencerEnabled: true,
      droneMasterVolume: 0.3, droneFilterCutoff: 2000, droneFilterResonance: 2,
      droneVoices: [
        { type: 'sine', freq: 196.0, volume: 0.4, detune: 1, pan: -0.3, adsr: { attack: 1.5, decay: 0.8, sustain: 0.7, release: 2.5 } },
        { type: 'sine', freq: 293.66, volume: 0.3, detune: -1, pan: 0.3, adsr: { attack: 2.0, decay: 1.0, sustain: 0.6, release: 3.0 } },
        { type: 'triangle', freq: 392.0, volume: 0.25, detune: 2, pan: -0.2, adsr: { attack: 2.5, decay: 1.5, sustain: 0.5, release: 3.5 } },
        { type: 'sine', freq: 523.25, volume: 0.15, detune: 0, pan: 0.2, adsr: { attack: 3.0, decay: 2.0, sustain: 0.4, release: 4.0 } }
      ],
      droneSequencerBpm: 82, droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Sub', type: 'sine', steps: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false], pitch: new Array(16).fill(48), volume: new Array(16).fill(0.4), adsr: { attack: 0.2, decay: 0.3, sustain: 0.5, release: 0.5 } },
        { name: 'Bass', type: 'sine', steps: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false], pitch: [48, 48, 52, 48, 48, 48, 55, 48, 48, 48, 52, 48, 48, 48, 55, 48], volume: new Array(16).fill(0.3), adsr: { attack: 0.1, decay: 0.2, sustain: 0.4, release: 0.4 } },
        { name: 'Lead', type: 'sine', steps: [false, true, false, true, false, true, false, true, false, true, false, true, false, true, false, true], pitch: [60, 64, 67, 72, 76, 72, 67, 64, 60, 64, 67, 72, 76, 72, 67, 64], volume: new Array(16).fill(0.2), adsr: { attack: 0.05, decay: 0.2, sustain: 0.3, release: 0.5 } },
        { name: 'Perc', type: 'auto', steps: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false], pitch: new Array(16).fill(36), volume: new Array(16).fill(0.15), adsr: { attack: 0.02, decay: 0.1, sustain: 0.1, release: 0.2 } }
      ]
    }
  },
  {
    name: "Midnight Lullaby",
    description: "Tender, intimate tones wrapped in soft warmth and gentle motion.",
    icon: Music,
    settings: {
      baseFreq: 174.61, freqRange: 349.23, freqMod: 60, ampMod: 0.6, cutoffMod: 1500, qMod: 3,
      scanSpeed: 0.25, scanScale: 1.3, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t*0.15 + i*0.35) * w/4", formulaY: "h/2 + Math.cos(t*0.12 + i*0.3) * h/4",
      activePreset: 2, enabledVoices: [true, true, true, true, false, false, false, false, true, true, true, true, false, false, false, false],
      isSequencerEnabled: false, bpm: 55,
      scaleName: 'Minor' as const, rootNoteIndex: 5, isEvolving: true, mutationAmount: 0.03,
      sequenceLength: 32, quantizeAmount: 1.0,
      characterEffect: 'sweeten' as const, movementEffect: 'doubler' as const,
      diffusionEffect: 'space' as const, textureEffect: 'cassette' as const,
      characterParams: { compression: 0.6, warmth: 0.75, bass: 0.55 },
      movementParams: { delay: 0.35, mix: 0.4, detune: 0.15 },
      diffusionParams: { size: 0.9, decay: 0.88, brightness: 0.4, mix: 0.8, predelay: 0.4 },
      textureParams: { bandwidth: 0.45, noise: 0.15, wow: 0.25 },
      adsr: { attack: 2.0, decay: 1.0, sustain: 0.7, release: 3.0 }
    }
  },
  {
    // Showcase for PLAN 16 and 17: hue picks the note (red is the root), greys keep
    // still, and everything is snapped to C pentatonic with a slow glide between notes.
    name: "Colour Wheel",
    description: "Hue plays the note, red is the root and greys stay still; always in key.",
    icon: Sparkles,
    settings: {
      baseFreq: 130.81, freqRange: 392, freqMod: 200, ampMod: 0.8, cutoffMod: 3000, qMod: 3,
      scanSpeed: 0.3, scanScale: 1.0, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t*0.7 + i*0.39) * w*0.42", formulaY: "h/2 + Math.cos(t*0.5 + i*0.61) * h*0.42",
      activePreset: 2, enabledVoices: new Array(16).fill(true), isSequencerEnabled: false, bpm: 72,
      scaleName: 'Pentatonic Major' as const, rootNoteIndex: 0, isEvolving: false, mutationAmount: 0.05,
      sequenceLength: 32, quantizeAmount: 1.0,
      pitchMode: 'octaves' as const, colourMode: 'oklab' as const, scaleLock: true, glide: 0.12, pitchModSemis: 12,
      characterEffect: 'sweeten' as const, movementEffect: 'vibrato' as const,
      diffusionEffect: 'space' as const, textureEffect: 'filter' as const,
      characterParams: { compression: 0.5, warmth: 0.6, bass: 0.5 },
      movementParams: { rate: 0.2, depth: 0.2 },
      diffusionParams: { size: 0.8, decay: 0.85, brightness: 0.6, mix: 0.6, predelay: 0.3 },
      textureParams: { cutoff: 0.4, resonance: 0.15, mode: 0.0 },
      adsr: { attack: 0.3, decay: 0.4, sustain: 0.7, release: 1.2 }
    }
  },
  {
    // Showcase for PLAN 16 and 17: a vertical line of voices sweeps left and right;
    // lighter (OKLab) is higher, in equal semitones, snapped to D Dorian.
    name: "Even Steps",
    description: "Lighter is higher: a line of voices sweeps the picture in even, in-key steps.",
    icon: Zap,
    settings: {
      baseFreq: 146.83, freqRange: 880, freqMod: 200, ampMod: 0.8, cutoffMod: 4000, qMod: 4,
      scanSpeed: 0.4, scanScale: 1.0, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t*0.6) * w*0.45", formulaY: "(i + 0.5) * h / n",
      activePreset: 0, enabledVoices: new Array(16).fill(true), isSequencerEnabled: false, bpm: 90,
      scaleName: 'Dorian' as const, rootNoteIndex: 2, isEvolving: false, mutationAmount: 0.05,
      sequenceLength: 32, quantizeAmount: 1.0,
      pitchMode: 'octaves' as const, colourMode: 'oklab' as const, scaleLock: true, glide: 0.03, pitchModSemis: 12,
      characterEffect: 'sweeten' as const, movementEffect: 'doubler' as const,
      diffusionEffect: 'space' as const, textureEffect: 'filter' as const,
      characterParams: { compression: 0.5, warmth: 0.5, bass: 0.5 },
      movementParams: { delay: 0.3, mix: 0.3, detune: 0.2 },
      diffusionParams: { size: 0.6, decay: 0.7, brightness: 0.6, mix: 0.45, predelay: 0.2 },
      textureParams: { cutoff: 0.075, resonance: 0.1, mode: 0.0 },
      adsr: { attack: 0.05, decay: 0.2, sustain: 0.8, release: 0.4 }
    },
    mapping: { frequency: 'lightness' as const, amplitude: 'brightness' as const }
  },
  {
    // Showcase for PLAN 6 and S4: sixteen fixed pitches over five and a half octaves,
    // E1 to C7, each lifted by the equal-loudness contour so the low end is heard.
    name: "Deep to Bright",
    description: "E1 to C7 in one line of voices, each as loud to the ear as the next.",
    icon: Waves,
    settings: {
      baseFreq: 41.2, freqRange: 2052, freqMod: 0, ampMod: 1.0, cutoffMod: 6000, qMod: 2,
      scanSpeed: 0.3, scanScale: 1.0, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t*0.5) * w*0.4", formulaY: "(i + 0.5) * h / n",
      activePreset: 0, enabledVoices: new Array(16).fill(true), isSequencerEnabled: false, bpm: 80,
      scaleName: 'Pentatonic Minor' as const, rootNoteIndex: 4, isEvolving: false, mutationAmount: 0.05,
      sequenceLength: 32, quantizeAmount: 1.0,
      pitchMode: 'octaves' as const, colourMode: 'oklab' as const, scaleLock: true, glide: 0.08, pitchModSemis: 0,
      loudnessContour: 1.0, autoLevel: true, triggerThreshold: 0.1,
      characterEffect: 'sweeten' as const, movementEffect: 'none' as const,
      diffusionEffect: 'space' as const, textureEffect: 'filter' as const,
      characterParams: { compression: 0.4, warmth: 0.5, bass: 0.5 },
      movementParams: { rate: 0.2, depth: 0.2 },
      diffusionParams: { size: 0.6, decay: 0.7, brightness: 0.5, mix: 0.35, predelay: 0.2 },
      textureParams: { cutoff: 0.652, resonance: 0.1, mode: 0.0 },
      adsr: { attack: 0.2, decay: 0.3, sustain: 0.8, release: 0.8 }
    },
    mapping: { frequency: 'y' as const, amplitude: 'brightness' as const }
  },
  {
    // Showcase for S4's Auto Level: only the brightest spots sound, so one to a handful of
    // voices play at a time, and a lone highlight is as clear as a crowd of them.
    name: "Highlights",
    description: "Only the brightest spots sing; one alone is as clear as a crowd.",
    icon: Sparkles,
    settings: {
      baseFreq: 196, freqRange: 1100, freqMod: 200, ampMod: 1.0, cutoffMod: 5000, qMod: 3,
      scanSpeed: 0.35, scanScale: 1.0, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t*0.37 + i*1.7) * w*0.46", formulaY: "h/2 + Math.cos(t*0.29 + i*2.3) * h*0.46",
      activePreset: 2, enabledVoices: new Array(16).fill(true), isSequencerEnabled: false, bpm: 80,
      scaleName: 'Pentatonic Major' as const, rootNoteIndex: 7, isEvolving: false, mutationAmount: 0.05,
      sequenceLength: 32, quantizeAmount: 1.0,
      pitchMode: 'octaves' as const, colourMode: 'oklab' as const, scaleLock: true, glide: 0.06, pitchModSemis: 12,
      loudnessContour: 0.7, autoLevel: true, triggerThreshold: 0.6,
      characterEffect: 'sweeten' as const, movementEffect: 'vibrato' as const,
      diffusionEffect: 'space' as const, textureEffect: 'filter' as const,
      characterParams: { compression: 0.3, warmth: 0.5, bass: 0.4 },
      movementParams: { rate: 0.3, depth: 0.15 },
      diffusionParams: { size: 0.85, decay: 0.85, brightness: 0.7, mix: 0.55, predelay: 0.3 },
      textureParams: { cutoff: 0.275, resonance: 0.1, mode: 0.0 },
      adsr: { attack: 0.08, decay: 0.3, sustain: 0.7, release: 1.0 }
    }
  },
  {
    // Showcase for PLAN 14m (S10): four voices an octave apart, each with a tone of its own.
    name: "Quartet",
    description: "Four voices, from bass to treble, each following a point of its own.",
    icon: Music,
    settings: {
      baseFreq: 98, freqRange: 784, freqMod: 200, ampMod: 1.0, cutoffMod: 4500, qMod: 3,
      scanSpeed: 0.35, scanScale: 1.0, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w*0.14 + (i + 0.5) / n * w*0.8", formulaY: "h/2 + Math.sin(t*0.45 + i*1.3) * h*0.38",
      activePreset: 1, enabledVoices: new Array(16).fill(true), voiceCount: 4 as const, isSequencerEnabled: false, bpm: 72,
      scaleName: 'Dorian' as const, rootNoteIndex: 7, isEvolving: false, mutationAmount: 0.05,
      sequenceLength: 32, quantizeAmount: 1.0,
      pitchMode: 'octaves' as const, colourMode: 'oklab' as const, scaleLock: true, glide: 0.07, pitchModSemis: 12,
      characterEffect: 'sweeten' as const, movementEffect: 'vibrato' as const,
      diffusionEffect: 'space' as const, textureEffect: 'filter' as const,
      characterParams: { compression: 0.3, warmth: 0.6, bass: 0.4 },
      movementParams: { rate: 0.3, depth: 0.12 },
      diffusionParams: { size: 0.75, decay: 0.75, brightness: 0.55, mix: 0.4, predelay: 0.25 },
      textureParams: { cutoff: 0.6, resonance: 0.1, mode: 0.0 },
      adsr: { attack: 0.15, decay: 0.3, sustain: 0.8, release: 0.9 }
    }
  },
  {
    // Showcase for PLAN 14m's Play on change: eight points cross the picture, and each one
    // sounds a short note only where the colour under it changes.
    name: "Skipping Stones",
    description: "Eight points skim the picture and ring only where its colours change.",
    icon: Droplets,
    settings: {
      baseFreq: 196, freqRange: 1175, freqMod: 200, ampMod: 1.0, cutoffMod: 5500, qMod: 2,
      scanSpeed: 0.5, scanScale: 1.0, scanCenterX: 0.5, scanCenterY: 0.5,
      formulaX: "w/2 + Math.sin(t*0.4 + i*0.39) * w*0.46", formulaY: "(i + 0.5) * h / n",
      activePreset: 0, enabledVoices: new Array(16).fill(true), voiceCount: 8 as const, playOnChange: true, changeAmount: 0.1,
      isSequencerEnabled: false, bpm: 84,
      scaleName: 'Pentatonic Major' as const, rootNoteIndex: 2, isEvolving: false, mutationAmount: 0.05,
      sequenceLength: 32, quantizeAmount: 1.0,
      pitchMode: 'octaves' as const, colourMode: 'oklab' as const, scaleLock: true, glide: 0.005, pitchModSemis: 12,
      triggerThreshold: 0.05,
      characterEffect: 'sweeten' as const, movementEffect: 'none' as const,
      diffusionEffect: 'space' as const, textureEffect: 'filter' as const,
      characterParams: { compression: 0.3, warmth: 0.5, bass: 0.4 },
      movementParams: { rate: 0.2, depth: 0.2 },
      diffusionParams: { size: 0.85, decay: 0.8, brightness: 0.65, mix: 0.45, predelay: 0.2 },
      textureParams: { cutoff: 0.7, resonance: 0.1, mode: 0.0 },
      adsr: { attack: 0.02, decay: 0.25, sustain: 0.35, release: 0.9 }
    }
  },
  ...RACK_PATCHES,
  FIRST_LIGHT
];

// A finger leaves no pointer behind to pull the scan points towards, but the browser
// reports its last tap as a mouse that never leaves.
const HAS_HOVER = typeof matchMedia !== 'function' || matchMedia('(hover: hover)').matches;

// The preset lists below are checked against these, so a misspelt wave or LFO target fails
// the typecheck instead of reaching the player.
type Adsr = { attack: number, decay: number, sustain: number, release: number };
// A drone or sequencer voice plays an oscillator's wave or one of the Rack's instruments.
type VoiceWave = WaveOption | RackModel;
type DroneVoice = { type: VoiceWave, freq: number, volume: number, detune: number, pan: number, adsr: Adsr };
type SeqVoice = { name: string, type: VoiceWave, steps: boolean[], probability: number[], duration: number[], pitch: number[], volume: number[], adsr: Adsr };
type SeqPresetVoice = Omit<SeqVoice, 'probability' | 'duration'> & Partial<Pick<SeqVoice, 'probability' | 'duration'>>;
interface DronePatch {
  name: string;
  description: string;
  settings: {
    isDroneEnabled: boolean;
    isDroneSequencerEnabled: boolean;
    droneMasterVolume: number;
    droneFilterCutoff: number;
    droneFilterResonance: number;
    droneSpread?: number;
    droneLfoFreq?: number;
    droneLfoAmount?: number;
    droneLfoTarget?: LfoTarget;
    droneSaturation?: number;
    droneReverbSend?: number;
    droneSubAmount?: number;
    droneVoices: DroneVoice[];
    droneSequencerBpm: number;
    droneSequencerSwing?: number;
    droneSequencerLinkToMatrix: boolean;
    droneSequencerVoices: SeqPresetVoice[];
  };
}
interface DronePreset {
  name: string;
  description: string;
  cutoff: number;
  resonance: number;
  spread: number;
  lfo?: { freq: number, amount: number, target: LfoTarget };
  saturation?: number;
  voices: DroneVoice[];
  rack?: RackDials;
}
interface SequencerPreset {
  name: string;
  description: string;
  bpm: number;
  voices: SeqPresetVoice[];
  rack?: RackDials;
}

const DRONE_PATCHES: DronePatch[] = [
  {
    name: "Deep Space Drone",
    description: "Low frequency sine waves with slow evolving filters and wide spread.",
    settings: {
      isDroneEnabled: true,
      isDroneSequencerEnabled: true,
      droneMasterVolume: 0.6,
      droneFilterCutoff: 150,
      droneFilterResonance: 4,
      droneSpread: 0.15,
      droneLfoFreq: 0.05,
      droneLfoAmount: 300,
      droneLfoTarget: 'cutoff',
      droneSaturation: 0.2,
      droneReverbSend: 0.4,
      droneSubAmount: 0.3,
      droneVoices: [
        { type: 'sine', freq: 55, volume: 0.8, detune: 0, pan: -0.2, adsr: { attack: 1.5, decay: 0.5, sustain: 0.8, release: 2.0 } },
        { type: 'sine', freq: 110, volume: 0.4, detune: 5, pan: 0.2, adsr: { attack: 2.0, decay: 0.8, sustain: 0.6, release: 2.5 } },
        { type: 'triangle', freq: 82.41, volume: 0.3, detune: -3, pan: -0.5, adsr: { attack: 1.0, decay: 0.4, sustain: 0.5, release: 1.5 } },
        { type: 'sine', freq: 41.2, volume: 0.5, detune: 0, pan: 0.5, adsr: { attack: 3.0, decay: 1.0, sustain: 0.9, release: 3.0 } }
      ],
      droneSequencerBpm: 60,
      droneSequencerSwing: 0,
      droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Sub', type: 'sine', steps: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.8, 0.5, 0.5, 0.5, 0.8, 0.5, 0.5, 0.5, 0.8, 0.5, 0.5, 0.5, 0.8, 0.5, 0.5, 0.5], probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.8), adsr: { attack: 0.1, decay: 0.2, sustain: 0.5, release: 0.5 } },
        { name: 'Bass', type: 'triangle', steps: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false], pitch: [48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48], volume: [0.5, 0.5, 0.6, 0.5, 0.5, 0.5, 0.6, 0.5, 0.5, 0.5, 0.6, 0.5, 0.5, 0.5, 0.6, 0.5], probability: new Array(16).fill(0.9), duration: new Array(16).fill(0.4), adsr: { attack: 0.05, decay: 0.1, sustain: 0.3, release: 0.2 } },
        { name: 'Pad', type: 'sine', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60], volume: [0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2], probability: new Array(16).fill(0.7), duration: new Array(16).fill(1.0), adsr: { attack: 0.5, decay: 0.5, sustain: 1.0, release: 1.0 } },
        { name: 'Perc', type: 'auto', steps: [false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5], probability: new Array(16).fill(0.5), duration: new Array(16).fill(0.1), adsr: { attack: 0.01, decay: 0.05, sustain: 0.1, release: 0.1 } }
      ]
    }
  },
  {
    name: "Techno Grit",
    description: "Aggressive square waves with a driving 16th note sequence and rhythmic LFO.",
    settings: {
      isDroneEnabled: true,
      isDroneSequencerEnabled: true,
      droneMasterVolume: 0.45,
      droneFilterCutoff: 1200,
      droneFilterResonance: 3,
      droneSpread: 0.05,
      droneLfoFreq: 1.5,
      droneLfoAmount: 350,
      droneLfoTarget: 'cutoff',
      droneSaturation: 0.25,
      droneReverbSend: 0.2,
      droneSubAmount: 0.5,
      droneVoices: [
        { type: 'square', freq: 55, volume: 0.5, detune: 10, pan: -0.3, adsr: { attack: 0.01, decay: 0.1, sustain: 0.6, release: 0.1 } },
        { type: 'square', freq: 55, volume: 0.5, detune: -10, pan: 0.3, adsr: { attack: 0.01, decay: 0.1, sustain: 0.6, release: 0.1 } },
        { type: 'sawtooth', freq: 110, volume: 0.3, detune: 5, pan: -0.5, adsr: { attack: 0.05, decay: 0.2, sustain: 0.4, release: 0.2 } },
        { type: 'square', freq: 110, volume: 0.3, detune: -5, pan: 0.5, adsr: { attack: 0.05, decay: 0.2, sustain: 0.4, release: 0.2 } }
      ],
      droneSequencerBpm: 128,
      droneSequencerSwing: 0.1,
      droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Sub', type: 'sine', steps: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [1.0, 0.5, 0.5, 0.5, 1.0, 0.5, 0.5, 0.5, 1.0, 0.5, 0.5, 0.5, 1.0, 0.5, 0.5, 0.5], probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.2), adsr: { attack: 0.01, decay: 0.1, sustain: 0.2, release: 0.1 } },
        { name: 'Bass', type: 'square', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [36, 36, 36, 36, 39, 39, 39, 39, 41, 41, 41, 41, 36, 36, 36, 36], volume: [0.8, 0.6, 0.8, 0.6, 0.8, 0.6, 0.8, 0.6, 0.8, 0.6, 0.8, 0.6, 0.8, 0.6, 0.8, 0.6], probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.1), adsr: { attack: 0.01, decay: 0.05, sustain: 0.3, release: 0.05 } },
        { name: 'Lead', type: 'sawtooth', steps: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false], pitch: [48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48], volume: [0.6, 0.5, 0.6, 0.5, 0.6, 0.5, 0.6, 0.5, 0.6, 0.5, 0.6, 0.5, 0.6, 0.5, 0.6, 0.5], probability: new Array(16).fill(0.8), duration: new Array(16).fill(0.3), adsr: { attack: 0.01, decay: 0.1, sustain: 0.4, release: 0.1 } },
        { name: 'Perc', type: 'auto', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.4, 0.3, 0.4, 0.3, 0.4, 0.3, 0.4, 0.3, 0.4, 0.3, 0.4, 0.3, 0.4, 0.3, 0.4, 0.3], probability: new Array(16).fill(0.6), duration: new Array(16).fill(0.05), adsr: { attack: 0.001, decay: 0.02, sustain: 0.0, release: 0.02 } }
      ]
    }
  },
  {
    name: "Ambient Shimmer",
    description: "High frequency sine waves with melodic sequencer and long release.",
    settings: {
      isDroneEnabled: true,
      isDroneSequencerEnabled: true,
      droneMasterVolume: 0.4,
      droneFilterCutoff: 2500,
      droneFilterResonance: 2,
      droneSpread: 0.3,
      droneLfoFreq: 0.2,
      droneLfoAmount: 0.5,
      droneLfoTarget: 'pan',
      droneSaturation: 0.1,
      droneReverbSend: 0.8,
      droneSubAmount: 0.1,
      droneVoices: [
        { type: 'sine', freq: 440, volume: 0.4, detune: 0, pan: -0.5, adsr: { attack: 2.0, decay: 1.0, sustain: 0.7, release: 3.0 } },
        { type: 'sine', freq: 659.25, volume: 0.3, detune: 5, pan: 0.5, adsr: { attack: 2.5, decay: 1.2, sustain: 0.6, release: 3.5 } },
        { type: 'sine', freq: 880, volume: 0.2, detune: -5, pan: -0.2, adsr: { attack: 3.0, decay: 1.5, sustain: 0.5, release: 4.0 } },
        { type: 'triangle', freq: 220, volume: 0.5, detune: 2, pan: 0.2, adsr: { attack: 1.5, decay: 0.8, sustain: 0.8, release: 2.5 } }
      ],
      droneSequencerBpm: 80,
      droneSequencerSwing: 0,
      droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Sub', type: 'sine', steps: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.5, 0.3, 0.3, 0.3, 0.5, 0.3, 0.3, 0.3, 0.5, 0.3, 0.3, 0.3, 0.5, 0.3, 0.3, 0.3], probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.9), adsr: { attack: 0.5, decay: 0.5, sustain: 0.5, release: 1.0 } },
        { name: 'Bass', type: 'sine', steps: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false], pitch: [48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48], volume: [0.3, 0.3, 0.4, 0.3, 0.3, 0.3, 0.4, 0.3, 0.3, 0.3, 0.4, 0.3, 0.3, 0.3, 0.4, 0.3], probability: new Array(16).fill(0.9), duration: new Array(16).fill(0.5), adsr: { attack: 0.3, decay: 0.3, sustain: 0.4, release: 0.8 } },
        { name: 'Lead', type: 'sine', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [60, 64, 67, 72, 76, 79, 84, 88, 91, 96, 100, 103, 108, 112, 115, 120], volume: [0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2], probability: new Array(16).fill(0.7), duration: new Array(16).fill(1.0), adsr: { attack: 1.0, decay: 1.0, sustain: 1.0, release: 2.0 } },
        { name: 'Perc', type: 'auto', steps: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4], probability: new Array(16).fill(0.5), duration: new Array(16).fill(0.2), adsr: { attack: 0.1, decay: 0.5, sustain: 0.1, release: 0.5 } }
      ]
    }
  },
  {
    name: "Industrial Pulse",
    description: "Sawtooth drones with a heavy, distorted rhythmic sequence and aggressive LFO.",
    settings: {
      isDroneEnabled: true,
      isDroneSequencerEnabled: true,
      droneMasterVolume: 0.45,
      droneFilterCutoff: 600,
      droneFilterResonance: 3,
      droneSpread: 0.1,
      droneLfoFreq: 2.0,
      droneLfoAmount: 400,
      droneLfoTarget: 'cutoff',
      droneSaturation: 0.3,
      droneReverbSend: 0.4,
      droneSubAmount: 0.4,
      droneVoices: [
        { type: 'sawtooth', freq: 41.2, volume: 0.5, detune: 8, pan: -0.4, adsr: { attack: 0.3, decay: 0.3, sustain: 0.7, release: 0.8 } },
        { type: 'sawtooth', freq: 41.2, volume: 0.5, detune: -8, pan: 0.4, adsr: { attack: 0.3, decay: 0.3, sustain: 0.7, release: 0.8 } },
        { type: 'triangle', freq: 82.41, volume: 0.4, detune: 4, pan: -0.2, adsr: { attack: 0.4, decay: 0.4, sustain: 0.6, release: 1.0 } },
        { type: 'sine', freq: 123.47, volume: 0.3, detune: 0, pan: 0.2, adsr: { attack: 0.5, decay: 0.5, sustain: 0.5, release: 1.2 } }
      ],
      droneSequencerBpm: 100,
      droneSequencerSwing: 0.2,
      droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Sub', type: 'sine', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28], volume: [1.0, 0.8, 1.0, 0.8, 1.0, 0.8, 1.0, 0.8, 1.0, 0.8, 1.0, 0.8, 1.0, 0.8, 1.0, 0.8], probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.1), adsr: { attack: 0.01, decay: 0.1, sustain: 0.5, release: 0.1 } },
        { name: 'Bass', type: 'sawtooth', steps: [true, false, true, false, true, false, true, false, true, false, true, false, true, false, true, false], pitch: [40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40], volume: [0.9, 0.5, 0.9, 0.5, 0.9, 0.5, 0.9, 0.5, 0.9, 0.5, 0.9, 0.5, 0.9, 0.5, 0.9, 0.5], probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.1), adsr: { attack: 0.01, decay: 0.1, sustain: 0.4, release: 0.1 } },
        { name: 'Lead', type: 'square', steps: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false], pitch: [52, 52, 52, 52, 55, 55, 55, 55, 52, 52, 52, 52, 55, 55, 55, 55], volume: [0.7, 0.5, 0.7, 0.5, 0.7, 0.5, 0.7, 0.5, 0.7, 0.5, 0.7, 0.5, 0.7, 0.5, 0.7, 0.5], probability: new Array(16).fill(0.8), duration: new Array(16).fill(0.2), adsr: { attack: 0.05, decay: 0.2, sustain: 0.3, release: 0.2 } },
        { name: 'Perc', type: 'auto', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.6, 0.4, 0.6, 0.4, 0.6, 0.4, 0.6, 0.4, 0.6, 0.4, 0.6, 0.4, 0.6, 0.4, 0.6, 0.4], probability: new Array(16).fill(0.6), duration: new Array(16).fill(0.05), adsr: { attack: 0.005, decay: 0.03, sustain: 0.0, release: 0.03 } }
      ]
    }
  },
  {
    name: "Ethereal Waves",
    description: "Wide spread oscillators with slow volume LFO and probabilistic sequencing.",
    settings: {
      isDroneEnabled: true,
      isDroneSequencerEnabled: true,
      droneMasterVolume: 0.5,
      droneFilterCutoff: 3000,
      droneFilterResonance: 1.5,
      droneSpread: 0.8,
      droneLfoFreq: 0.1,
      droneLfoAmount: 0.8,
      droneLfoTarget: 'volume',
      droneSaturation: 0.3,
      droneReverbSend: 0.6,
      droneSubAmount: 0.2,
      droneVoices: [
        { type: 'sine', freq: 220, volume: 0.5, detune: 0, pan: -0.8, adsr: { attack: 4.0, decay: 2.0, sustain: 0.8, release: 5.0 } },
        { type: 'sine', freq: 330, volume: 0.4, detune: 10, pan: 0.8, adsr: { attack: 5.0, decay: 2.5, sustain: 0.7, release: 6.0 } },
        { type: 'sine', freq: 440, volume: 0.3, detune: -10, pan: -0.4, adsr: { attack: 6.0, decay: 3.0, sustain: 0.6, release: 7.0 } },
        { type: 'sine', freq: 110, volume: 0.6, detune: 0, pan: 0.4, adsr: { attack: 3.0, decay: 1.5, sustain: 0.9, release: 4.0 } }
      ],
      droneSequencerBpm: 45,
      droneSequencerSwing: 0,
      droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Lead', type: 'sine', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [72, 74, 76, 79, 81, 84, 86, 88, 91, 93, 96, 98, 100, 103, 105, 108], volume: [0.3, 0.2, 0.3, 0.2, 0.3, 0.2, 0.3, 0.2, 0.3, 0.2, 0.3, 0.2, 0.3, 0.2, 0.3, 0.2], probability: [0.4, 0.2, 0.5, 0.3, 0.6, 0.4, 0.7, 0.5, 0.8, 0.6, 0.9, 0.7, 1.0, 0.8, 0.9, 0.7], duration: new Array(16).fill(1.0), adsr: { attack: 2.0, decay: 1.0, sustain: 1.0, release: 3.0 } },
        { name: 'Bass', type: 'sine', steps: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false], pitch: [48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48], volume: [0.4, 0.3, 0.3, 0.3, 0.4, 0.3, 0.3, 0.3, 0.4, 0.3, 0.3, 0.3, 0.4, 0.3, 0.3, 0.3], probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.8), adsr: { attack: 1.0, decay: 1.0, sustain: 0.8, release: 2.0 } },
        { name: 'Pad', type: 'sine', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60], volume: [0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1], probability: new Array(16).fill(0.6), duration: new Array(16).fill(1.0), adsr: { attack: 3.0, decay: 3.0, sustain: 1.0, release: 4.0 } },
        { name: 'Perc', type: 'auto', steps: [false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2], probability: new Array(16).fill(0.3), duration: new Array(16).fill(0.1), adsr: { attack: 0.5, decay: 0.5, sustain: 0.1, release: 0.5 } }
      ]
    }
  },
  {
    name: "Cosmic Cathedral",
    description: "Wide reverby drone with slow arpeggiated sequencer and celestial sine waves.",
    settings: {
      isDroneEnabled: true,
      isDroneSequencerEnabled: true,
      droneMasterVolume: 0.45,
      droneFilterCutoff: 2200,
      droneFilterResonance: 2.5,
      droneSpread: 0.7,
      droneLfoFreq: 0.08,
      droneLfoAmount: 400,
      droneLfoTarget: 'cutoff',
      droneSaturation: 0.15,
      droneReverbSend: 0.9,
      droneSubAmount: 0.2,
      droneVoices: [
        { type: 'sine', freq: 130.81, volume: 0.5, detune: 3, pan: -0.6, adsr: { attack: 3.0, decay: 1.5, sustain: 0.8, release: 5.0 } },
        { type: 'sine', freq: 196.0, volume: 0.4, detune: -3, pan: 0.6, adsr: { attack: 3.5, decay: 2.0, sustain: 0.7, release: 5.5 } },
        { type: 'sine', freq: 261.63, volume: 0.3, detune: 5, pan: -0.3, adsr: { attack: 4.0, decay: 2.5, sustain: 0.6, release: 6.0 } },
        { type: 'triangle', freq: 65.41, volume: 0.6, detune: 0, pan: 0.3, adsr: { attack: 2.5, decay: 1.0, sustain: 0.9, release: 4.0 } }
      ],
      droneSequencerBpm: 70,
      droneSequencerSwing: 0.05,
      droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Sub', type: 'sine', steps: [true, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.6, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.6, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3], probability: new Array(16).fill(1.0), duration: new Array(16).fill(1.0), adsr: { attack: 0.8, decay: 0.5, sustain: 0.7, release: 1.5 } },
        { name: 'Bass', type: 'sine', steps: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false], pitch: [48, 48, 48, 48, 52, 52, 52, 52, 48, 48, 48, 48, 55, 55, 55, 55], volume: [0.4, 0.3, 0.3, 0.3, 0.5, 0.3, 0.3, 0.3, 0.4, 0.3, 0.3, 0.3, 0.5, 0.3, 0.3, 0.3], probability: new Array(16).fill(0.9), duration: new Array(16).fill(0.8), adsr: { attack: 0.5, decay: 0.4, sustain: 0.6, release: 1.0 } },
        { name: 'Lead', type: 'sine', steps: [true, false, true, false, true, false, true, false, true, false, true, false, true, false, true, false], pitch: [60, 60, 64, 64, 67, 67, 72, 72, 76, 76, 72, 72, 67, 67, 64, 64], volume: [0.25, 0.2, 0.25, 0.2, 0.25, 0.2, 0.25, 0.2, 0.25, 0.2, 0.25, 0.2, 0.25, 0.2, 0.25, 0.2], probability: new Array(16).fill(0.7), duration: new Array(16).fill(1.0), adsr: { attack: 1.5, decay: 1.0, sustain: 0.8, release: 2.5 } },
        { name: 'Perc', type: 'auto', steps: [false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2], probability: new Array(16).fill(0.3), duration: new Array(16).fill(0.2), adsr: { attack: 0.3, decay: 0.3, sustain: 0.1, release: 0.5 } }
      ]
    }
  },
  {
    name: "Neon Underground",
    description: "Punchy sawtooth and square waves with fast glitchy sequencer and high saturation.",
    settings: {
      isDroneEnabled: true,
      isDroneSequencerEnabled: true,
      droneMasterVolume: 0.45,
      droneFilterCutoff: 1800,
      droneFilterResonance: 3,
      droneSpread: 0.1,
      droneLfoFreq: 2.0,
      droneLfoAmount: 350,
      droneLfoTarget: 'cutoff',
      droneSaturation: 0.3,
      droneReverbSend: 0.25,
      droneSubAmount: 0.35,
      droneVoices: [
        { type: 'sawtooth', freq: 55, volume: 0.45, detune: 5, pan: -0.3, adsr: { attack: 0.05, decay: 0.15, sustain: 0.6, release: 0.3 } },
        { type: 'triangle', freq: 55, volume: 0.4, detune: -5, pan: 0.3, adsr: { attack: 0.05, decay: 0.15, sustain: 0.6, release: 0.3 } },
        { type: 'sawtooth', freq: 110, volume: 0.3, detune: 6, pan: -0.5, adsr: { attack: 0.08, decay: 0.2, sustain: 0.5, release: 0.4 } },
        { type: 'sine', freq: 110, volume: 0.25, detune: -6, pan: 0.5, adsr: { attack: 0.08, decay: 0.2, sustain: 0.5, release: 0.4 } }
      ],
      droneSequencerBpm: 140,
      droneSequencerSwing: 0.15,
      droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Sub', type: 'sine', steps: [true, false, false, true, false, false, true, false, true, false, false, true, false, false, true, false], pitch: [30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30], volume: [1.0, 0.5, 0.5, 0.8, 0.5, 0.5, 1.0, 0.5, 0.9, 0.5, 0.5, 0.8, 0.5, 0.5, 1.0, 0.5], probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.1), adsr: { attack: 0.005, decay: 0.05, sustain: 0.3, release: 0.05 } },
        { name: 'Bass', type: 'square', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [36, 36, 39, 36, 41, 36, 39, 36, 36, 36, 39, 36, 43, 36, 41, 36], volume: [0.8, 0.5, 0.7, 0.5, 0.8, 0.5, 0.7, 0.5, 0.8, 0.5, 0.7, 0.5, 0.9, 0.5, 0.7, 0.5], probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.08), adsr: { attack: 0.005, decay: 0.03, sustain: 0.4, release: 0.03 } },
        { name: 'Lead', type: 'sawtooth', steps: [false, true, false, true, false, true, false, true, false, true, false, true, false, true, false, true], pitch: [48, 51, 48, 53, 48, 55, 48, 53, 48, 51, 48, 53, 48, 56, 48, 53], volume: [0.5, 0.6, 0.5, 0.7, 0.5, 0.6, 0.5, 0.7, 0.5, 0.6, 0.5, 0.7, 0.5, 0.8, 0.5, 0.7], probability: [1.0, 0.9, 1.0, 0.8, 1.0, 0.7, 1.0, 0.9, 1.0, 0.9, 1.0, 0.8, 1.0, 0.6, 1.0, 0.9], duration: new Array(16).fill(0.15), adsr: { attack: 0.005, decay: 0.05, sustain: 0.5, release: 0.08 } },
        { name: 'Perc', type: 'auto', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [42, 38, 42, 38, 42, 38, 42, 38, 42, 38, 42, 38, 42, 38, 42, 38], volume: [0.5, 0.3, 0.5, 0.3, 0.5, 0.3, 0.5, 0.3, 0.5, 0.3, 0.5, 0.3, 0.5, 0.3, 0.5, 0.3], probability: [1.0, 0.5, 0.8, 0.4, 1.0, 0.5, 0.8, 0.4, 1.0, 0.5, 0.8, 0.4, 1.0, 0.5, 0.8, 0.4], duration: new Array(16).fill(0.03), adsr: { attack: 0.001, decay: 0.02, sustain: 0.0, release: 0.02 } }
      ]
    }
  },
  {
    name: "Frozen Tundra",
    description: "Sparse, cold sine tones with minimal sequencing and wide stereo field.",
    settings: {
      isDroneEnabled: true,
      isDroneSequencerEnabled: true,
      droneMasterVolume: 0.35,
      droneFilterCutoff: 350,
      droneFilterResonance: 3,
      droneSpread: 0.95,
      droneLfoFreq: 0.03,
      droneLfoAmount: 150,
      droneLfoTarget: 'cutoff',
      droneSaturation: 0.05,
      droneReverbSend: 0.85,
      droneSubAmount: 0.15,
      droneVoices: [
        { type: 'sine', freq: 73.42, volume: 0.4, detune: 1, pan: -0.9, adsr: { attack: 5.0, decay: 3.0, sustain: 0.7, release: 8.0 } },
        { type: 'sine', freq: 110.0, volume: 0.3, detune: -1, pan: 0.9, adsr: { attack: 6.0, decay: 3.5, sustain: 0.6, release: 9.0 } },
        { type: 'triangle', freq: 146.83, volume: 0.2, detune: 2, pan: -0.5, adsr: { attack: 7.0, decay: 4.0, sustain: 0.5, release: 10.0 } },
        { type: 'sine', freq: 55.0, volume: 0.5, detune: 0, pan: 0.0, adsr: { attack: 4.0, decay: 2.0, sustain: 0.8, release: 7.0 } }
      ],
      droneSequencerBpm: 50,
      droneSequencerSwing: 0,
      droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Sub', type: 'sine', steps: [true, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.5, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2], probability: new Array(16).fill(1.0), duration: new Array(16).fill(1.0), adsr: { attack: 1.5, decay: 1.0, sustain: 0.6, release: 3.0 } },
        { name: 'Bass', type: 'sine', steps: [false, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false], pitch: [48, 48, 48, 48, 48, 48, 48, 48, 50, 50, 50, 50, 48, 48, 48, 48], volume: [0.3, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.35, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2], probability: new Array(16).fill(0.8), duration: new Array(16).fill(0.9), adsr: { attack: 1.0, decay: 0.8, sustain: 0.5, release: 2.0 } },
        { name: 'Pad', type: 'sine', steps: [true, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false], pitch: [60, 60, 60, 60, 60, 60, 60, 60, 64, 64, 64, 64, 60, 60, 60, 60], volume: [0.15, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.15, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1], probability: new Array(16).fill(0.6), duration: new Array(16).fill(1.0), adsr: { attack: 3.0, decay: 2.0, sustain: 0.9, release: 5.0 } },
        { name: 'Perc', type: 'auto', steps: [false, false, false, false, false, false, false, false, false, false, false, false, true, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.15, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.2, 0.1, 0.1, 0.1], probability: new Array(16).fill(0.4), duration: new Array(16).fill(0.3), adsr: { attack: 0.2, decay: 0.3, sustain: 0.1, release: 0.5 } }
      ]
    }
  },
  {
    name: "Volcanic Rumble",
    description: "Deep aggressive bass with driving rhythm, high saturation, and square/sawtooth waves.",
    settings: {
      isDroneEnabled: true,
      isDroneSequencerEnabled: true,
      droneMasterVolume: 0.45,
      droneFilterCutoff: 800,
      droneFilterResonance: 3,
      droneSpread: 0.06,
      droneLfoFreq: 1.0,
      droneLfoAmount: 300,
      droneLfoTarget: 'cutoff',
      droneSaturation: 0.25,
      droneReverbSend: 0.35,
      droneSubAmount: 0.45,
      droneVoices: [
        { type: 'sine', freq: 36.71, volume: 0.55, detune: 3, pan: -0.2, adsr: { attack: 0.15, decay: 0.3, sustain: 0.7, release: 0.6 } },
        { type: 'triangle', freq: 36.71, volume: 0.5, detune: -3, pan: 0.2, adsr: { attack: 0.15, decay: 0.3, sustain: 0.7, release: 0.6 } },
        { type: 'sine', freq: 73.42, volume: 0.35, detune: 5, pan: -0.4, adsr: { attack: 0.2, decay: 0.3, sustain: 0.6, release: 0.8 } },
        { type: 'triangle', freq: 55.0, volume: 0.4, detune: -2, pan: 0.4, adsr: { attack: 0.2, decay: 0.35, sustain: 0.65, release: 0.8 } }
      ],
      droneSequencerBpm: 110,
      droneSequencerSwing: 0.25,
      droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Sub', type: 'sine', steps: [true, false, true, false, true, false, true, false, true, false, true, false, true, false, true, false], pitch: [24, 24, 24, 24, 24, 24, 24, 24, 24, 24, 24, 24, 24, 24, 24, 24], volume: [1.0, 0.6, 0.9, 0.6, 1.0, 0.6, 0.9, 0.6, 1.0, 0.6, 0.9, 0.6, 1.0, 0.6, 0.9, 0.6], probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.15), adsr: { attack: 0.01, decay: 0.08, sustain: 0.4, release: 0.08 } },
        { name: 'Bass', type: 'sawtooth', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [36, 36, 36, 36, 38, 38, 38, 38, 36, 36, 36, 36, 41, 41, 41, 41], volume: [0.9, 0.6, 0.8, 0.6, 0.9, 0.6, 0.8, 0.6, 0.9, 0.6, 0.8, 0.6, 1.0, 0.7, 0.9, 0.6], probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.1), adsr: { attack: 0.01, decay: 0.06, sustain: 0.5, release: 0.06 } },
        { name: 'Lead', type: 'square', steps: [false, false, false, true, false, false, false, true, false, false, false, true, false, false, true, true], pitch: [48, 48, 48, 48, 48, 48, 48, 51, 48, 48, 48, 53, 48, 48, 48, 48], volume: [0.5, 0.4, 0.5, 0.7, 0.5, 0.4, 0.5, 0.7, 0.5, 0.4, 0.5, 0.8, 0.5, 0.4, 0.7, 0.7], probability: new Array(16).fill(0.9), duration: new Array(16).fill(0.12), adsr: { attack: 0.01, decay: 0.08, sustain: 0.4, release: 0.1 } },
        { name: 'Perc', type: 'auto', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [36, 40, 36, 40, 36, 40, 36, 40, 36, 40, 36, 40, 36, 40, 36, 40], volume: [0.7, 0.4, 0.6, 0.4, 0.7, 0.4, 0.6, 0.4, 0.7, 0.4, 0.6, 0.4, 0.7, 0.4, 0.6, 0.4], probability: [1.0, 0.7, 0.9, 0.6, 1.0, 0.7, 0.9, 0.6, 1.0, 0.7, 0.9, 0.6, 1.0, 0.7, 0.9, 0.6], duration: new Array(16).fill(0.04), adsr: { attack: 0.002, decay: 0.02, sustain: 0.0, release: 0.02 } }
      ]
    }
  },
  {
    name: "Stellar Nursery",
    description: "Ethereal high-frequency tones with probabilistic sequencing and gentle sine/triangle blend.",
    settings: {
      isDroneEnabled: true,
      isDroneSequencerEnabled: true,
      droneMasterVolume: 0.4,
      droneFilterCutoff: 3200,
      droneFilterResonance: 1.8,
      droneSpread: 0.85,
      droneLfoFreq: 0.12,
      droneLfoAmount: 0.6,
      droneLfoTarget: 'pan',
      droneSaturation: 0.1,
      droneReverbSend: 0.75,
      droneSubAmount: 0.1,
      droneVoices: [
        { type: 'sine', freq: 523.25, volume: 0.35, detune: 4, pan: -0.7, adsr: { attack: 3.0, decay: 2.0, sustain: 0.7, release: 5.0 } },
        { type: 'triangle', freq: 659.25, volume: 0.25, detune: -4, pan: 0.7, adsr: { attack: 3.5, decay: 2.5, sustain: 0.6, release: 5.5 } },
        { type: 'sine', freq: 783.99, volume: 0.2, detune: 7, pan: -0.4, adsr: { attack: 4.0, decay: 3.0, sustain: 0.5, release: 6.0 } },
        { type: 'triangle', freq: 392.0, volume: 0.4, detune: -2, pan: 0.4, adsr: { attack: 2.5, decay: 1.5, sustain: 0.8, release: 4.5 } }
      ],
      droneSequencerBpm: 90,
      droneSequencerSwing: 0,
      droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Sub', type: 'sine', steps: [true, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false], pitch: [48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48], volume: [0.4, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.4, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2], probability: new Array(16).fill(0.8), duration: new Array(16).fill(1.0), adsr: { attack: 0.8, decay: 0.5, sustain: 0.6, release: 1.5 } },
        { name: 'Bass', type: 'triangle', steps: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false], pitch: [60, 60, 64, 60, 60, 60, 67, 60, 60, 60, 64, 60, 60, 60, 72, 60], volume: [0.2, 0.2, 0.3, 0.2, 0.2, 0.2, 0.3, 0.2, 0.2, 0.2, 0.3, 0.2, 0.2, 0.2, 0.35, 0.2], probability: new Array(16).fill(0.7), duration: new Array(16).fill(0.8), adsr: { attack: 0.5, decay: 0.4, sustain: 0.5, release: 1.0 } },
        { name: 'Lead', type: 'sine', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [72, 76, 79, 84, 79, 76, 72, 67, 72, 76, 79, 84, 88, 84, 79, 76], volume: [0.2, 0.15, 0.2, 0.15, 0.2, 0.15, 0.2, 0.15, 0.2, 0.15, 0.2, 0.15, 0.25, 0.15, 0.2, 0.15], probability: [0.5, 0.3, 0.6, 0.4, 0.7, 0.3, 0.5, 0.2, 0.6, 0.4, 0.7, 0.5, 0.8, 0.3, 0.5, 0.4], duration: new Array(16).fill(1.0), adsr: { attack: 1.5, decay: 1.0, sustain: 0.8, release: 2.5 } },
        { name: 'Perc', type: 'auto', steps: [false, false, false, true, false, false, false, true, false, false, false, true, false, false, false, true], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: [0.15, 0.1, 0.1, 0.2, 0.1, 0.1, 0.1, 0.2, 0.1, 0.1, 0.1, 0.2, 0.1, 0.1, 0.1, 0.25], probability: [0.3, 0.2, 0.2, 0.6, 0.3, 0.2, 0.2, 0.6, 0.3, 0.2, 0.2, 0.6, 0.3, 0.2, 0.2, 0.7], duration: new Array(16).fill(0.15), adsr: { attack: 0.1, decay: 0.2, sustain: 0.1, release: 0.3 } }
      ]
    }
  },
  {
    name: "Warm Embrace",
    description: "Gentle sine chord with lush harmony and soft LFO movement.",
    settings: {
      isDroneEnabled: true, isDroneSequencerEnabled: false,
      droneMasterVolume: 0.4, droneFilterCutoff: 1500, droneFilterResonance: 1.5,
      droneSpread: 0.6, droneLfoFreq: 0.08, droneLfoAmount: 200, droneLfoTarget: 'cutoff',
      droneSaturation: 0.1, droneReverbSend: 0.7, droneSubAmount: 0.2,
      droneVoices: [
        { type: 'sine', freq: 130.81, volume: 0.5, detune: 1, pan: -0.3, adsr: { attack: 3.0, decay: 1.5, sustain: 0.85, release: 4.0 } },
        { type: 'sine', freq: 164.81, volume: 0.4, detune: -1, pan: 0.3, adsr: { attack: 3.5, decay: 2.0, sustain: 0.8, release: 4.5 } },
        { type: 'sine', freq: 196.0, volume: 0.35, detune: 2, pan: -0.5, adsr: { attack: 4.0, decay: 2.5, sustain: 0.75, release: 5.0 } },
        { type: 'triangle', freq: 261.63, volume: 0.25, detune: 0, pan: 0.5, adsr: { attack: 4.5, decay: 3.0, sustain: 0.7, release: 5.5 } }
      ],
      droneSequencerBpm: 60, droneSequencerSwing: 0, droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Sub', type: 'sine', steps: new Array(16).fill(false), pitch: new Array(16).fill(36), volume: new Array(16).fill(0.3), probability: new Array(16).fill(1.0), duration: new Array(16).fill(1.0), adsr: { attack: 0.5, decay: 0.3, sustain: 0.5, release: 1.0 } },
        { name: 'Bass', type: 'sine', steps: new Array(16).fill(false), pitch: new Array(16).fill(48), volume: new Array(16).fill(0.2), probability: new Array(16).fill(1.0), duration: new Array(16).fill(1.0), adsr: { attack: 0.3, decay: 0.2, sustain: 0.4, release: 0.5 } },
        { name: 'Pad', type: 'sine', steps: new Array(16).fill(false), pitch: new Array(16).fill(60), volume: new Array(16).fill(0.1), probability: new Array(16).fill(1.0), duration: new Array(16).fill(1.0), adsr: { attack: 1.0, decay: 0.5, sustain: 0.8, release: 1.5 } },
        { name: 'Perc', type: 'auto', steps: new Array(16).fill(false), pitch: new Array(16).fill(36), volume: new Array(16).fill(0.1), probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.5), adsr: { attack: 0.05, decay: 0.1, sustain: 0.1, release: 0.2 } }
      ]
    }
  },
  {
    name: "Ocean Lullaby",
    description: "Gentle wave-like sine oscillations with slow pan LFO and wide stereo.",
    settings: {
      isDroneEnabled: true, isDroneSequencerEnabled: true,
      droneMasterVolume: 0.35, droneFilterCutoff: 1000, droneFilterResonance: 2,
      droneSpread: 0.9, droneLfoFreq: 0.05, droneLfoAmount: 0.7, droneLfoTarget: 'pan',
      droneSaturation: 0.05, droneReverbSend: 0.85, droneSubAmount: 0.15,
      droneVoices: [
        { type: 'sine', freq: 110, volume: 0.45, detune: 2, pan: -0.6, adsr: { attack: 4.0, decay: 2.0, sustain: 0.8, release: 5.0 } },
        { type: 'sine', freq: 164.81, volume: 0.35, detune: -2, pan: 0.6, adsr: { attack: 5.0, decay: 2.5, sustain: 0.7, release: 6.0 } },
        { type: 'triangle', freq: 220, volume: 0.25, detune: 3, pan: -0.3, adsr: { attack: 6.0, decay: 3.0, sustain: 0.6, release: 7.0 } },
        { type: 'sine', freq: 82.41, volume: 0.55, detune: 0, pan: 0.0, adsr: { attack: 3.0, decay: 1.5, sustain: 0.9, release: 4.0 } }
      ],
      droneSequencerBpm: 55, droneSequencerSwing: 0, droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Sub', type: 'sine', steps: [true, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false], pitch: new Array(16).fill(36), volume: [0.4, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.4, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2], probability: new Array(16).fill(1.0), duration: new Array(16).fill(1.0), adsr: { attack: 1.0, decay: 0.5, sustain: 0.7, release: 2.0 } },
        { name: 'Wave', type: 'sine', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [48, 50, 52, 55, 57, 55, 52, 50, 48, 50, 52, 55, 57, 55, 52, 50], volume: new Array(16).fill(0.15), probability: new Array(16).fill(0.7), duration: new Array(16).fill(0.8), adsr: { attack: 1.5, decay: 1.0, sustain: 0.8, release: 2.5 } },
        { name: 'Chime', type: 'triangle', steps: [false, false, false, true, false, false, false, true, false, false, false, true, false, false, false, true], pitch: [72, 72, 72, 76, 72, 72, 72, 79, 72, 72, 72, 76, 72, 72, 72, 72], volume: new Array(16).fill(0.1), probability: new Array(16).fill(0.4), duration: new Array(16).fill(0.3), adsr: { attack: 0.05, decay: 0.3, sustain: 0.2, release: 0.8 } },
        { name: 'Perc', type: 'auto', steps: new Array(16).fill(false), pitch: new Array(16).fill(36), volume: new Array(16).fill(0.1), probability: new Array(16).fill(0.3), duration: new Array(16).fill(0.2), adsr: { attack: 0.1, decay: 0.2, sustain: 0.1, release: 0.3 } }
      ]
    }
  },
  {
    name: "Healing Bells",
    description: "Pure harmonic sine tones with bell-like intervals and gentle reverb.",
    settings: {
      isDroneEnabled: true, isDroneSequencerEnabled: true,
      droneMasterVolume: 0.35, droneFilterCutoff: 3500, droneFilterResonance: 1,
      droneSpread: 0.7, droneLfoFreq: 0.06, droneLfoAmount: 100, droneLfoTarget: 'cutoff',
      droneSaturation: 0.05, droneReverbSend: 0.9, droneSubAmount: 0.1,
      droneVoices: [
        { type: 'sine', freq: 261.63, volume: 0.4, detune: 0, pan: -0.5, adsr: { attack: 3.0, decay: 2.0, sustain: 0.7, release: 5.0 } },
        { type: 'sine', freq: 329.63, volume: 0.35, detune: 1, pan: 0.5, adsr: { attack: 3.5, decay: 2.5, sustain: 0.65, release: 5.5 } },
        { type: 'sine', freq: 392.0, volume: 0.3, detune: -1, pan: -0.3, adsr: { attack: 4.0, decay: 3.0, sustain: 0.6, release: 6.0 } },
        { type: 'sine', freq: 523.25, volume: 0.2, detune: 0, pan: 0.3, adsr: { attack: 4.5, decay: 3.5, sustain: 0.55, release: 6.5 } }
      ],
      droneSequencerBpm: 70, droneSequencerSwing: 0, droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Root', type: 'sine', steps: [true, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false], pitch: new Array(16).fill(48), volume: [0.5, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.5, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2], probability: new Array(16).fill(1.0), duration: new Array(16).fill(1.0), adsr: { attack: 0.8, decay: 0.5, sustain: 0.7, release: 1.5 } },
        { name: 'Bell 1', type: 'sine', steps: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false], pitch: [60, 60, 64, 60, 60, 60, 67, 60, 60, 60, 64, 60, 60, 60, 72, 60], volume: new Array(16).fill(0.2), probability: new Array(16).fill(0.7), duration: new Array(16).fill(0.5), adsr: { attack: 0.02, decay: 0.5, sustain: 0.3, release: 1.5 } },
        { name: 'Bell 2', type: 'sine', steps: [false, false, false, true, false, false, false, true, false, false, false, true, false, false, false, true], pitch: [67, 67, 67, 72, 67, 67, 67, 76, 67, 67, 67, 72, 67, 67, 67, 67], volume: new Array(16).fill(0.15), probability: new Array(16).fill(0.5), duration: new Array(16).fill(0.4), adsr: { attack: 0.01, decay: 0.4, sustain: 0.2, release: 1.2 } },
        { name: 'Perc', type: 'auto', steps: new Array(16).fill(false), pitch: new Array(16).fill(36), volume: new Array(16).fill(0.1), probability: new Array(16).fill(0.2), duration: new Array(16).fill(0.2), adsr: { attack: 0.05, decay: 0.1, sustain: 0.1, release: 0.3 } }
      ]
    }
  },
  {
    name: "Starlit Canopy",
    description: "Twinkling high-frequency tones beneath a warm low drone blanket.",
    settings: {
      isDroneEnabled: true, isDroneSequencerEnabled: true,
      droneMasterVolume: 0.4, droneFilterCutoff: 2800, droneFilterResonance: 1.5,
      droneSpread: 0.8, droneLfoFreq: 0.04, droneLfoAmount: 0.5, droneLfoTarget: 'volume',
      droneSaturation: 0.08, droneReverbSend: 0.8, droneSubAmount: 0.2,
      droneVoices: [
        { type: 'sine', freq: 65.41, volume: 0.6, detune: 1, pan: -0.2, adsr: { attack: 3.0, decay: 1.5, sustain: 0.85, release: 4.0 } },
        { type: 'sine', freq: 130.81, volume: 0.4, detune: -1, pan: 0.2, adsr: { attack: 3.5, decay: 2.0, sustain: 0.8, release: 4.5 } },
        { type: 'triangle', freq: 196.0, volume: 0.3, detune: 2, pan: -0.4, adsr: { attack: 4.0, decay: 2.5, sustain: 0.7, release: 5.0 } },
        { type: 'sine', freq: 261.63, volume: 0.2, detune: 0, pan: 0.4, adsr: { attack: 4.5, decay: 3.0, sustain: 0.65, release: 5.5 } }
      ],
      droneSequencerBpm: 80, droneSequencerSwing: 0, droneSequencerLinkToMatrix: true,
      droneSequencerVoices: [
        { name: 'Bass', type: 'sine', steps: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false], pitch: new Array(16).fill(36), volume: [0.5, 0.3, 0.3, 0.3, 0.5, 0.3, 0.3, 0.3, 0.5, 0.3, 0.3, 0.3, 0.5, 0.3, 0.3, 0.3], probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.8), adsr: { attack: 0.3, decay: 0.3, sustain: 0.5, release: 0.8 } },
        { name: 'Pad', type: 'sine', steps: [true, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false], pitch: [48, 48, 48, 48, 48, 48, 48, 48, 52, 52, 52, 52, 52, 52, 52, 52], volume: new Array(16).fill(0.2), probability: new Array(16).fill(0.8), duration: new Array(16).fill(1.0), adsr: { attack: 2.0, decay: 1.0, sustain: 0.8, release: 3.0 } },
        { name: 'Twinkle', type: 'sine', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [72, 79, 84, 76, 72, 84, 79, 76, 72, 79, 84, 76, 72, 84, 79, 76], volume: new Array(16).fill(0.1), probability: [0.3, 0.2, 0.4, 0.2, 0.3, 0.4, 0.2, 0.3, 0.3, 0.2, 0.4, 0.2, 0.3, 0.4, 0.2, 0.3], duration: new Array(16).fill(0.2), adsr: { attack: 0.01, decay: 0.2, sustain: 0.1, release: 0.5 } },
        { name: 'Perc', type: 'auto', steps: [false, false, false, false, false, false, false, false, false, false, false, false, true, false, false, false], pitch: new Array(16).fill(36), volume: new Array(16).fill(0.1), probability: new Array(16).fill(0.3), duration: new Array(16).fill(0.15), adsr: { attack: 0.05, decay: 0.15, sustain: 0.1, release: 0.3 } }
      ]
    }
  }
];

const DRONE_PRESETS: DronePreset[] = [
  {
    name: "Deep Space",
    description: "Low-frequency rumbles and ethereal high-frequency sparkles.",
    cutoff: 400,
    resonance: 4,
    spread: 0.8,
    voices: [
      { type: 'sine', freq: 55, volume: 0.6, detune: 2, pan: -0.4, adsr: { attack: 1.0, decay: 0.5, sustain: 0.8, release: 2.0 } },
      { type: 'sine', freq: 110, volume: 0.4, detune: -2, pan: 0.4, adsr: { attack: 1.5, decay: 0.8, sustain: 0.7, release: 2.5 } },
      { type: 'sine', freq: 164.81, volume: 0.3, detune: 0, pan: -0.2, adsr: { attack: 2.0, decay: 1.0, sustain: 0.6, release: 3.0 } },
      { type: 'sine', freq: 220, volume: 0.2, detune: 4, pan: 0.2, adsr: { attack: 2.5, decay: 1.2, sustain: 0.5, release: 3.5 } }
    ]
  },
  {
    name: "Industrial Hum",
    description: "Gritty, resonant textures with a mechanical feel.",
    cutoff: 1200,
    resonance: 8,
    spread: 0.3,
    voices: [
      { type: 'square', freq: 60, volume: 0.5, detune: 10, pan: -0.2, adsr: { attack: 0.1, decay: 0.2, sustain: 0.9, release: 0.5 } },
      { type: 'sawtooth', freq: 120, volume: 0.3, detune: -10, pan: 0.2, adsr: { attack: 0.2, decay: 0.3, sustain: 0.8, release: 0.6 } },
      { type: 'square', freq: 180, volume: 0.2, detune: 5, pan: -0.5, adsr: { attack: 0.3, decay: 0.4, sustain: 0.7, release: 0.7 } },
      { type: 'sawtooth', freq: 240, volume: 0.1, detune: -5, pan: 0.5, adsr: { attack: 0.4, decay: 0.5, sustain: 0.6, release: 0.8 } }
    ]
  },
  {
    name: "Angelic Choir",
    description: "Soft, harmonic sine waves creating a peaceful atmosphere.",
    cutoff: 2500,
    resonance: 1,
    spread: 0.9,
    voices: [
      { type: 'sine', freq: 220, volume: 0.4, detune: 1, pan: -0.6, adsr: { attack: 2.0, decay: 1.0, sustain: 1.0, release: 4.0 } },
      { type: 'sine', freq: 330, volume: 0.3, detune: -1, pan: 0.6, adsr: { attack: 2.5, decay: 1.5, sustain: 0.9, release: 4.5 } },
      { type: 'sine', freq: 440, volume: 0.2, detune: 2, pan: -0.3, adsr: { attack: 3.0, decay: 2.0, sustain: 0.8, release: 5.0 } },
      { type: 'sine', freq: 660, volume: 0.1, detune: -2, pan: 0.3, adsr: { attack: 3.5, decay: 2.5, sustain: 0.7, release: 5.5 } }
    ]
  },
  {
    name: "Vortex",
    description: "Swirling, detuned saw waves with wide stereo spread.",
    cutoff: 800,
    resonance: 12,
    spread: 1.0,
    voices: [
      { type: 'sawtooth', freq: 82.41, volume: 0.5, detune: 15, pan: -0.8, adsr: { attack: 0.5, decay: 0.5, sustain: 0.7, release: 1.0 } },
      { type: 'sawtooth', freq: 164.81, volume: 0.4, detune: -15, pan: 0.8, adsr: { attack: 0.6, decay: 0.6, sustain: 0.6, release: 1.2 } },
      { type: 'sawtooth', freq: 246.94, volume: 0.3, detune: 10, pan: -0.4, adsr: { attack: 0.7, decay: 0.7, sustain: 0.5, release: 1.4 } },
      { type: 'sawtooth', freq: 329.63, volume: 0.2, detune: -10, pan: 0.4, adsr: { attack: 0.8, decay: 0.8, sustain: 0.4, release: 1.6 } }
    ]
  },
  {
    name: "Subterranean",
    description: "Ultra-low frequency rumbles from deep below the earth.",
    cutoff: 200,
    resonance: 6,
    spread: 0.5,
    voices: [
      { type: 'triangle', freq: 30, volume: 0.7, detune: 3, pan: -0.3, adsr: { attack: 2.0, decay: 1.0, sustain: 0.9, release: 3.0 } },
      { type: 'sine', freq: 45, volume: 0.6, detune: -2, pan: 0.3, adsr: { attack: 2.5, decay: 1.5, sustain: 0.85, release: 3.5 } },
      { type: 'triangle', freq: 60, volume: 0.5, detune: 1, pan: -0.5, adsr: { attack: 3.0, decay: 2.0, sustain: 0.8, release: 4.0 } },
      { type: 'sine', freq: 80, volume: 0.4, detune: -1, pan: 0.5, adsr: { attack: 3.5, decay: 2.5, sustain: 0.75, release: 4.5 } }
    ]
  },
  {
    name: "Crystal Caves",
    description: "High-pitched shimmering tones with crystalline detune.",
    cutoff: 4000,
    resonance: 2,
    spread: 0.7,
    voices: [
      { type: 'triangle', freq: 880, volume: 0.3, detune: 20, pan: -0.6, adsr: { attack: 0.8, decay: 0.4, sustain: 0.6, release: 1.5 } },
      { type: 'triangle', freq: 1200, volume: 0.25, detune: -25, pan: 0.6, adsr: { attack: 1.0, decay: 0.5, sustain: 0.5, release: 1.8 } },
      { type: 'triangle', freq: 1600, volume: 0.2, detune: 30, pan: -0.3, adsr: { attack: 1.2, decay: 0.6, sustain: 0.4, release: 2.0 } },
      { type: 'triangle', freq: 2000, volume: 0.15, detune: -18, pan: 0.3, adsr: { attack: 1.5, decay: 0.8, sustain: 0.3, release: 2.5 } }
    ]
  },
  {
    name: "Dark Matter",
    description: "Thick, dissonant square waves creating an ominous wall of sound.",
    cutoff: 600,
    resonance: 10,
    spread: 0.4,
    voices: [
      { type: 'square', freq: 40, volume: 0.6, detune: 25, pan: -0.4, adsr: { attack: 0.3, decay: 0.2, sustain: 0.95, release: 0.8 } },
      { type: 'square', freq: 42, volume: 0.55, detune: -30, pan: 0.4, adsr: { attack: 0.35, decay: 0.25, sustain: 0.9, release: 0.9 } },
      { type: 'square', freq: 80, volume: 0.4, detune: 18, pan: -0.2, adsr: { attack: 0.4, decay: 0.3, sustain: 0.85, release: 1.0 } },
      { type: 'square', freq: 100, volume: 0.35, detune: -22, pan: 0.2, adsr: { attack: 0.5, decay: 0.35, sustain: 0.8, release: 1.2 } }
    ]
  },
  {
    name: "Solar Wind",
    description: "Gentle sawtooth currents sweeping across the stereo field.",
    cutoff: 1800,
    resonance: 3,
    spread: 1.0,
    voices: [
      { type: 'sawtooth', freq: 150, volume: 0.35, detune: 5, pan: -0.9, adsr: { attack: 1.5, decay: 0.8, sustain: 0.7, release: 2.5 } },
      { type: 'sawtooth', freq: 225, volume: 0.3, detune: -7, pan: 0.9, adsr: { attack: 2.0, decay: 1.0, sustain: 0.6, release: 3.0 } },
      { type: 'sawtooth', freq: 337, volume: 0.25, detune: 3, pan: -0.5, adsr: { attack: 2.5, decay: 1.2, sustain: 0.55, release: 3.5 } },
      { type: 'sawtooth', freq: 500, volume: 0.2, detune: -4, pan: 0.5, adsr: { attack: 3.0, decay: 1.5, sustain: 0.5, release: 4.0 } }
    ]
  },
  {
    name: "Tibetan Bowl",
    description: "Pure sine harmonics in perfect ratios evoking singing bowls.",
    cutoff: 3500,
    resonance: 1,
    spread: 0.6,
    voices: [
      { type: 'sine', freq: 130.81, volume: 0.5, detune: 0, pan: -0.4, adsr: { attack: 4.0, decay: 2.0, sustain: 0.9, release: 6.0 } },
      { type: 'sine', freq: 261.63, volume: 0.4, detune: 1, pan: 0.4, adsr: { attack: 4.5, decay: 2.5, sustain: 0.85, release: 6.5 } },
      { type: 'sine', freq: 392.44, volume: 0.3, detune: -1, pan: -0.2, adsr: { attack: 5.0, decay: 3.0, sustain: 0.8, release: 7.0 } },
      { type: 'sine', freq: 523.25, volume: 0.25, detune: 0, pan: 0.2, adsr: { attack: 5.5, decay: 3.5, sustain: 0.75, release: 7.5 } }
    ]
  },
  {
    name: "Machine Room",
    description: "Aggressive mechanical squares with tight panning and heavy resonance.",
    cutoff: 900,
    resonance: 14,
    spread: 0.2,
    voices: [
      { type: 'square', freq: 50, volume: 0.6, detune: 0, pan: -0.15, adsr: { attack: 0.02, decay: 0.05, sustain: 0.95, release: 0.1 } },
      { type: 'square', freq: 100, volume: 0.5, detune: 3, pan: 0.15, adsr: { attack: 0.02, decay: 0.05, sustain: 0.9, release: 0.1 } },
      { type: 'square', freq: 150, volume: 0.4, detune: -3, pan: -0.1, adsr: { attack: 0.03, decay: 0.06, sustain: 0.85, release: 0.12 } },
      { type: 'square', freq: 200, volume: 0.3, detune: 5, pan: 0.1, adsr: { attack: 0.03, decay: 0.06, sustain: 0.8, release: 0.12 } }
    ]
  },
  {
    name: "Northern Lights",
    description: "Slowly evolving sine and triangle blend with aurora-like movement.",
    cutoff: 2000,
    resonance: 2.5,
    spread: 0.9,
    voices: [
      { type: 'sine', freq: 180, volume: 0.4, detune: 25, pan: -0.7, adsr: { attack: 5.0, decay: 3.0, sustain: 0.7, release: 7.0 } },
      { type: 'triangle', freq: 270, volume: 0.35, detune: -30, pan: 0.7, adsr: { attack: 6.0, decay: 3.5, sustain: 0.65, release: 8.0 } },
      { type: 'sine', freq: 400, volume: 0.3, detune: 20, pan: -0.4, adsr: { attack: 7.0, decay: 4.0, sustain: 0.6, release: 9.0 } },
      { type: 'triangle', freq: 600, volume: 0.2, detune: -35, pan: 0.4, adsr: { attack: 8.0, decay: 5.0, sustain: 0.55, release: 10.0 } }
    ]
  },
  {
    name: "Tectonic Plates",
    description: "Very low frequency rumbles at the threshold of hearing.",
    cutoff: 100,
    resonance: 5,
    spread: 0.3,
    voices: [
      { type: 'sine', freq: 20, volume: 0.8, detune: 2, pan: -0.2, adsr: { attack: 4.0, decay: 2.0, sustain: 0.95, release: 5.0 } },
      { type: 'triangle', freq: 30, volume: 0.7, detune: -3, pan: 0.2, adsr: { attack: 4.5, decay: 2.5, sustain: 0.9, release: 5.5 } },
      { type: 'sine', freq: 40, volume: 0.6, detune: 1, pan: -0.3, adsr: { attack: 5.0, decay: 3.0, sustain: 0.85, release: 6.0 } },
      { type: 'triangle', freq: 55, volume: 0.5, detune: -2, pan: 0.3, adsr: { attack: 5.5, decay: 3.5, sustain: 0.8, release: 6.5 } }
    ]
  },
  {
    // Showcase for PLAN 6: the volume LFO as a tremolo on the drone's bus, in percent.
    // At 70 % the drone swings between 30 % and 100 % of its level and never above it;
    // the same slider used to swing each voice's gain by up to ±1000.
    name: "Tremolo Choir",
    description: "A warm chord pulsing at 4 Hz, 70 % deep, never over its level.",
    cutoff: 1800,
    resonance: 2,
    spread: 0.2,
    lfo: { freq: 4, amount: 0.7, target: 'volume' as const },
    saturation: 0.05,
    voices: [
      { type: 'triangle', freq: 130.81, volume: 0.5, detune: -3, pan: -0.4, adsr: { attack: 1.0, decay: 0.5, sustain: 0.8, release: 2.0 } },
      { type: 'sine', freq: 196.0, volume: 0.4, detune: 3, pan: 0.4, adsr: { attack: 1.0, decay: 0.5, sustain: 0.8, release: 2.0 } },
      { type: 'sine', freq: 329.63, volume: 0.3, detune: -2, pan: -0.2, adsr: { attack: 1.0, decay: 0.5, sustain: 0.8, release: 2.0 } },
      { type: 'triangle', freq: 493.88, volume: 0.2, detune: 2, pan: 0.2, adsr: { attack: 1.0, decay: 0.5, sustain: 0.8, release: 2.0 } }
    ]
  }
];

const SEQUENCER_PRESETS: SequencerPreset[] = [
  {
    name: "Minimal Pulse",
    description: "A clean, driving 4/4 rhythm with a simple bassline.",
    bpm: 124,
    voices: [
      { name: 'Kick', type: 'sine', steps: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false], pitch: new Array(16).fill(36), volume: new Array(16).fill(0.8), probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.1), adsr: { attack: 0.01, decay: 0.1, sustain: 0.0, release: 0.1 } },
      { name: 'Bass', type: 'triangle', steps: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false], pitch: [36, 36, 39, 36, 36, 36, 41, 36, 36, 36, 39, 36, 36, 36, 43, 36], volume: new Array(16).fill(0.6), probability: new Array(16).fill(0.9), duration: new Array(16).fill(0.2), adsr: { attack: 0.05, decay: 0.2, sustain: 0.3, release: 0.2 } },
      { name: 'Hats', type: 'auto', steps: [false, true, false, true, false, true, false, true, false, true, false, true, false, true, false, true], pitch: new Array(16).fill(72), volume: new Array(16).fill(0.3), probability: new Array(16).fill(0.7), duration: new Array(16).fill(0.05), adsr: { attack: 0.001, decay: 0.02, sustain: 0.0, release: 0.02 } },
      { name: 'Lead', type: 'sine', steps: [false, false, false, false, false, false, false, false, true, false, true, false, false, true, false, false], pitch: [60, 63, 65, 67, 70, 72, 75, 77, 60, 63, 65, 67, 70, 72, 75, 77], volume: new Array(16).fill(0.4), probability: new Array(16).fill(0.6), duration: new Array(16).fill(0.4), adsr: { attack: 0.1, decay: 0.3, sustain: 0.5, release: 0.4 } }
    ]
  },
  {
    name: "Dreamy Arp",
    description: "Soft, cascading melodies with long release times.",
    bpm: 90,
    voices: [
      { name: 'Low', type: 'sine', steps: [true, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false], pitch: new Array(16).fill(48), volume: new Array(16).fill(0.5), probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.8), adsr: { attack: 0.5, decay: 0.5, sustain: 0.5, release: 1.0 } },
      { name: 'Mid', type: 'sine', steps: [true, false, true, false, true, false, true, false, true, false, true, false, true, false, true, false], pitch: [60, 64, 67, 72, 60, 64, 67, 72, 60, 64, 67, 72, 60, 64, 67, 72], volume: new Array(16).fill(0.3), probability: new Array(16).fill(0.8), duration: new Array(16).fill(0.4), adsr: { attack: 0.2, decay: 0.4, sustain: 0.6, release: 0.8 } },
      { name: 'High', type: 'sine', steps: [false, true, false, true, false, true, false, true, false, true, false, true, false, true, false, true], pitch: [72, 76, 79, 84, 72, 76, 79, 84, 72, 76, 79, 84, 72, 76, 79, 84], volume: new Array(16).fill(0.2), probability: new Array(16).fill(0.6), duration: new Array(16).fill(0.3), adsr: { attack: 0.1, decay: 0.3, sustain: 0.5, release: 1.2 } },
      { name: 'Perc', type: 'auto', steps: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false], pitch: new Array(16).fill(36), volume: new Array(16).fill(0.2), probability: new Array(16).fill(0.4), duration: new Array(16).fill(0.1), adsr: { attack: 0.05, decay: 0.2, sustain: 0.1, release: 0.5 } }
    ]
  },
  {
    name: "Glitch Hop",
    description: "Complex, syncopated rhythms with varying probabilities.",
    bpm: 110,
    voices: [
      { name: 'Kick', type: 'sine', steps: [true, false, false, true, false, false, true, false, false, true, false, false, true, false, false, false], pitch: new Array(16).fill(36), volume: new Array(16).fill(0.7), probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.1), adsr: { attack: 0.01, decay: 0.1, sustain: 0.0, release: 0.1 } },
      { name: 'Snare', type: 'auto', steps: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false], pitch: new Array(16).fill(48), volume: new Array(16).fill(0.6), probability: new Array(16).fill(0.9), duration: new Array(16).fill(0.05), adsr: { attack: 0.001, decay: 0.05, sustain: 0.0, release: 0.05 } },
      { name: 'Glitch', type: 'square', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [48, 52, 55, 60, 64, 67, 72, 76, 48, 52, 55, 60, 64, 67, 72, 76], volume: new Array(16).fill(0.3), probability: [0.2, 0.4, 0.1, 0.5, 0.3, 0.6, 0.2, 0.4, 0.1, 0.5, 0.3, 0.6, 0.2, 0.4, 0.1, 0.5], duration: new Array(16).fill(0.05), adsr: { attack: 0.001, decay: 0.02, sustain: 0.1, release: 0.02 } },
      { name: 'Lead', type: 'sawtooth', steps: [false, true, false, false, true, false, true, true, false, false, true, false, false, true, false, true], pitch: [60, 62, 64, 65, 67, 69, 71, 72, 60, 62, 64, 65, 67, 69, 71, 72], volume: new Array(16).fill(0.4), probability: new Array(16).fill(0.7), duration: new Array(16).fill(0.2), adsr: { attack: 0.05, decay: 0.1, sustain: 0.4, release: 0.2 } }
    ]
  },
  {
    name: "Solar Winds",
    description: "Bright, shimmering textures that evolve over time.",
    bpm: 75,
    voices: [
      { name: 'Drone', type: 'sine', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: new Array(16).fill(60), volume: new Array(16).fill(0.2), probability: new Array(16).fill(1.0), duration: new Array(16).fill(1.0), adsr: { attack: 1.0, decay: 1.0, sustain: 1.0, release: 2.0 } },
      { name: 'Sparkle', type: 'sine', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [72, 79, 84, 91, 96, 103, 108, 115, 72, 79, 84, 91, 96, 103, 108, 115], volume: new Array(16).fill(0.15), probability: new Array(16).fill(0.5), duration: new Array(16).fill(0.5), adsr: { attack: 0.5, decay: 0.5, sustain: 0.5, release: 1.5 } },
      { name: 'Bass', type: 'sine', steps: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false], pitch: new Array(16).fill(36), volume: new Array(16).fill(0.4), probability: new Array(16).fill(0.9), duration: new Array(16).fill(0.8), adsr: { attack: 0.2, decay: 0.4, sustain: 0.6, release: 0.8 } },
      { name: 'Effect', type: 'auto', steps: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false], pitch: new Array(16).fill(60), volume: new Array(16).fill(0.1), probability: new Array(16).fill(0.3), duration: new Array(16).fill(0.2), adsr: { attack: 0.1, decay: 0.8, sustain: 0.1, release: 0.8 } }
    ]
  },
  {
    name: "Acid Rain",
    description: "Squelchy, resonant basslines with high-energy percussion.",
    bpm: 132,
    voices: [
      { name: 'Kick', type: 'sine', steps: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: new Array(16).fill(0.9), probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.1), adsr: { attack: 0.005, decay: 0.15, sustain: 0.0, release: 0.1 } },
      { name: '303', type: 'sawtooth', steps: [true, true, false, true, true, false, true, true, false, true, true, false, true, true, false, true], pitch: [36, 48, 36, 39, 48, 36, 41, 48, 36, 43, 48, 36, 39, 48, 36, 41], volume: new Array(16).fill(0.6), probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.2), adsr: { attack: 0.01, decay: 0.2, sustain: 0.2, release: 0.1 } },
      { name: 'Hats', type: 'auto', steps: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false], pitch: new Array(16).fill(72), volume: new Array(16).fill(0.4), probability: new Array(16).fill(0.8), duration: new Array(16).fill(0.05), adsr: { attack: 0.001, decay: 0.05, sustain: 0.0, release: 0.05 } },
      { name: 'Lead', type: 'square', steps: [false, false, false, false, true, true, true, true, false, false, false, false, true, true, true, true], pitch: [60, 63, 65, 67, 72, 75, 77, 84, 60, 63, 65, 67, 72, 75, 77, 84], volume: new Array(16).fill(0.3), probability: new Array(16).fill(0.7), duration: new Array(16).fill(0.1), adsr: { attack: 0.05, decay: 0.1, sustain: 0.3, release: 0.2 } }
    ]
  },
  {
    name: "Cyber Jazz",
    description: "Complex chords and syncopated rhythms with a futuristic feel.",
    bpm: 105,
    voices: [
      { name: 'Kick', type: 'sine', steps: [true, false, false, true, false, false, true, false, false, true, false, false, true, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: new Array(16).fill(0.7), probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.1), adsr: { attack: 0.01, decay: 0.1, sustain: 0.0, release: 0.1 } },
      { name: 'Keys', type: 'sine', steps: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false], pitch: [60, 64, 67, 71, 60, 64, 67, 71, 60, 64, 67, 71, 60, 64, 67, 71], volume: new Array(16).fill(0.4), probability: new Array(16).fill(0.9), duration: new Array(16).fill(0.6), adsr: { attack: 0.2, decay: 0.4, sustain: 0.6, release: 0.8 } },
      { name: 'Bass', type: 'sine', steps: [false, true, false, false, false, true, false, false, false, true, false, false, false, true, false, false], pitch: [36, 41, 43, 48, 36, 41, 43, 48, 36, 41, 43, 48, 36, 41, 43, 48], volume: new Array(16).fill(0.5), probability: new Array(16).fill(0.8), duration: new Array(16).fill(0.3), adsr: { attack: 0.1, decay: 0.2, sustain: 0.4, release: 0.3 } },
      { name: 'Hats', type: 'auto', steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: new Array(16).fill(72), volume: [0.1, 0.2, 0.1, 0.3, 0.1, 0.2, 0.1, 0.3, 0.1, 0.2, 0.1, 0.3, 0.1, 0.2, 0.1, 0.3], probability: new Array(16).fill(0.9), duration: new Array(16).fill(0.02), adsr: { attack: 0.001, decay: 0.01, sustain: 0.0, release: 0.01 } }
    ]
  },
  {
    name: "Ambient Drift",
    description: "Slow, evolving melodic textures.",
    bpm: 60,
    voices: [
      { name: "Pad 1", type: "sine", steps: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false], pitch: [48, 52, 55, 60, 48, 52, 55, 60, 48, 52, 55, 60, 48, 52, 55, 60], volume: new Array(16).fill(0.5), probability: new Array(16).fill(1.0), duration: new Array(16).fill(1.0), adsr: { attack: 2.0, decay: 1.0, sustain: 0.8, release: 3.0 } },
      { name: "Pad 2", type: "sine", steps: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false], pitch: [60, 64, 67, 72, 60, 64, 67, 72, 60, 64, 67, 72, 60, 64, 67, 72], volume: new Array(16).fill(0.4), probability: new Array(16).fill(0.8), duration: new Array(16).fill(1.0), adsr: { attack: 2.5, decay: 1.5, sustain: 0.7, release: 3.5 } },
      { name: "Pluck", type: "triangle", steps: [false, true, false, true, false, true, false, true, false, true, false, true, false, true, false, true], pitch: [72, 76, 79, 84, 72, 76, 79, 84, 72, 76, 79, 84, 72, 76, 79, 84], volume: new Array(16).fill(0.2), probability: new Array(16).fill(0.6), duration: new Array(16).fill(0.3), adsr: { attack: 0.01, decay: 0.3, sustain: 0.1, release: 0.5 } },
      { name: "Bass", type: "sine", steps: [true, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36], volume: new Array(16).fill(0.6), probability: new Array(16).fill(1.0), duration: new Array(16).fill(1.0), adsr: { attack: 0.5, decay: 0.5, sustain: 0.5, release: 1.0 } }
    ]
  },
  {
    name: "Techno Pulse",
    description: "Driving 4/4 beat with industrial accents.",
    bpm: 128,
    voices: [
      { name: "Kick", type: "sine", steps: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false], pitch: new Array(16).fill(36), volume: new Array(16).fill(0.9), probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.1), adsr: { attack: 0.01, decay: 0.1, sustain: 0, release: 0.1 } },
      { name: "Clap", type: "auto", steps: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false], pitch: new Array(16).fill(60), volume: new Array(16).fill(0.7), probability: new Array(16).fill(0.8), duration: new Array(16).fill(0.05), adsr: { attack: 0.01, decay: 0.05, sustain: 0, release: 0.05 } },
      { name: "Hat", type: "auto", steps: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false], pitch: new Array(16).fill(84), volume: new Array(16).fill(0.5), probability: new Array(16).fill(0.9), duration: new Array(16).fill(0.02), adsr: { attack: 0.01, decay: 0.02, sustain: 0, release: 0.02 } },
      { name: "Synth", type: "sawtooth", steps: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true], pitch: [36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36].map(p => p + (Math.random() > 0.5 ? 12 : 0)), volume: new Array(16).fill(0.3), probability: new Array(16).fill(0.7), duration: new Array(16).fill(0.1), adsr: { attack: 0.01, decay: 0.05, sustain: 0.2, release: 0.1 } }
    ]
  },
  {
    name: "Gentle Cascade",
    description: "Soft descending arpeggios over a warm bass heartbeat.",
    bpm: 85,
    voices: [
      { name: "Bass", type: "sine", steps: [true, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false], pitch: new Array(16).fill(40), volume: new Array(16).fill(0.5), probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.6), adsr: { attack: 0.08, decay: 0.4, sustain: 0.3, release: 0.5 } },
      { name: "Arp", type: "sine", steps: [true, false, true, false, true, false, true, false, true, false, true, false, true, false, true, false], pitch: [72, 72, 69, 69, 67, 67, 64, 64, 72, 72, 69, 69, 67, 67, 64, 64], volume: [0.4, 0.3, 0.35, 0.3, 0.35, 0.3, 0.3, 0.25, 0.4, 0.3, 0.35, 0.3, 0.35, 0.3, 0.3, 0.25], probability: new Array(16).fill(0.85), duration: new Array(16).fill(0.35), adsr: { attack: 0.05, decay: 0.25, sustain: 0.2, release: 0.4 } },
      { name: "Chime", type: "triangle", steps: [false, false, false, true, false, false, false, false, false, false, false, true, false, false, false, false], pitch: [84, 84, 84, 84, 84, 84, 84, 84, 88, 88, 88, 88, 88, 88, 88, 88], volume: new Array(16).fill(0.2), probability: new Array(16).fill(0.6), duration: new Array(16).fill(0.5), adsr: { attack: 0.01, decay: 0.4, sustain: 0.1, release: 0.6 } },
      { name: "Pad", type: "sine", steps: [true, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false], pitch: [60, 60, 60, 60, 60, 60, 60, 60, 64, 64, 64, 64, 64, 64, 64, 64], volume: new Array(16).fill(0.25), probability: new Array(16).fill(1.0), duration: new Array(16).fill(2.0), adsr: { attack: 1.0, decay: 0.8, sustain: 0.6, release: 1.5 } }
    ]
  },
  {
    name: "Crystalline Arp",
    description: "Sparkling ascending patterns like light through a prism.",
    bpm: 100,
    voices: [
      { name: "Bass", type: "triangle", steps: [true, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false], pitch: new Array(16).fill(43), volume: new Array(16).fill(0.4), probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.5), adsr: { attack: 0.05, decay: 0.3, sustain: 0.3, release: 0.4 } },
      { name: "Crystal 1", type: "sine", steps: [true, false, false, true, false, false, true, false, false, true, false, false, true, false, false, true], pitch: [60, 60, 60, 64, 64, 64, 67, 67, 67, 72, 72, 72, 76, 76, 76, 79], volume: [0.35, 0.3, 0.3, 0.35, 0.3, 0.3, 0.35, 0.3, 0.3, 0.35, 0.3, 0.3, 0.35, 0.3, 0.3, 0.35], probability: new Array(16).fill(0.9), duration: new Array(16).fill(0.3), adsr: { attack: 0.01, decay: 0.2, sustain: 0.15, release: 0.4 } },
      { name: "Crystal 2", type: "sine", steps: [false, false, true, false, false, true, false, false, true, false, false, true, false, false, true, false], pitch: [67, 67, 72, 72, 76, 76, 79, 79, 84, 84, 79, 79, 76, 76, 72, 72], volume: new Array(16).fill(0.25), probability: new Array(16).fill(0.7), duration: new Array(16).fill(0.25), adsr: { attack: 0.01, decay: 0.15, sustain: 0.1, release: 0.35 } },
      { name: "Shimmer", type: "sine", steps: [false, true, false, false, false, true, false, false, false, true, false, false, false, true, false, false], pitch: new Array(16).fill(96), volume: new Array(16).fill(0.1), probability: new Array(16).fill(0.5), duration: new Array(16).fill(0.15), adsr: { attack: 0.005, decay: 0.1, sustain: 0.0, release: 0.2 } }
    ]
  },
  {
    name: "Twilight Waltz",
    description: "A dreamy 3/4 feel with gentle melodic motion.",
    bpm: 92,
    voices: [
      { name: "Bass", type: "sine", steps: [true, false, false, false, false, false, true, false, false, false, false, false, true, false, false, false], pitch: [41, 41, 41, 41, 41, 41, 45, 45, 45, 45, 45, 45, 43, 43, 43, 43], volume: new Array(16).fill(0.45), probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.5), adsr: { attack: 0.06, decay: 0.3, sustain: 0.3, release: 0.4 } },
      { name: "Melody", type: "triangle", steps: [false, false, true, false, false, true, false, false, true, false, false, true, false, false, true, false], pitch: [65, 65, 69, 69, 69, 72, 72, 72, 74, 74, 74, 72, 72, 72, 69, 69], volume: [0.35, 0.35, 0.4, 0.35, 0.35, 0.38, 0.35, 0.35, 0.4, 0.35, 0.35, 0.38, 0.35, 0.35, 0.38, 0.35], probability: new Array(16).fill(0.85), duration: new Array(16).fill(0.4), adsr: { attack: 0.04, decay: 0.25, sustain: 0.25, release: 0.5 } },
      { name: "Harmony", type: "sine", steps: [true, false, false, false, false, false, true, false, false, false, false, false, true, false, false, false], pitch: [60, 60, 60, 60, 60, 60, 64, 64, 64, 64, 64, 64, 62, 62, 62, 62], volume: new Array(16).fill(0.2), probability: new Array(16).fill(0.9), duration: new Array(16).fill(1.2), adsr: { attack: 0.5, decay: 0.5, sustain: 0.4, release: 0.8 } },
      { name: "Bell", type: "sine", steps: [false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, true], pitch: new Array(16).fill(84), volume: new Array(16).fill(0.15), probability: new Array(16).fill(0.4), duration: new Array(16).fill(0.3), adsr: { attack: 0.005, decay: 0.3, sustain: 0.05, release: 0.5 } }
    ]
  },
  {
    name: "Peaceful Meadow",
    description: "Birdsong-inspired patterns over a warm harmonic bed.",
    bpm: 76,
    voices: [
      { name: "Ground", type: "sine", steps: [true, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false], pitch: new Array(16).fill(48), volume: new Array(16).fill(0.4), probability: new Array(16).fill(1.0), duration: new Array(16).fill(1.5), adsr: { attack: 0.3, decay: 0.6, sustain: 0.5, release: 1.0 } },
      { name: "Harmony", type: "sine", steps: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false], pitch: [55, 55, 55, 55, 55, 55, 55, 55, 57, 57, 57, 57, 57, 57, 57, 57], volume: new Array(16).fill(0.3), probability: new Array(16).fill(0.9), duration: new Array(16).fill(1.0), adsr: { attack: 0.2, decay: 0.5, sustain: 0.4, release: 0.8 } },
      { name: "Bird 1", type: "sine", steps: [false, true, false, false, false, false, true, false, false, false, true, false, false, false, false, true], pitch: [84, 88, 84, 84, 84, 84, 91, 84, 84, 84, 86, 84, 84, 84, 84, 89], volume: [0.15, 0.2, 0.15, 0.15, 0.15, 0.15, 0.18, 0.15, 0.15, 0.15, 0.17, 0.15, 0.15, 0.15, 0.15, 0.2], probability: new Array(16).fill(0.5), duration: new Array(16).fill(0.12), adsr: { attack: 0.005, decay: 0.08, sustain: 0.0, release: 0.15 } },
      { name: "Bird 2", type: "triangle", steps: [false, false, false, true, false, false, false, false, false, true, false, false, false, false, true, false], pitch: [79, 79, 79, 81, 79, 79, 79, 79, 79, 83, 79, 79, 79, 79, 84, 79], volume: new Array(16).fill(0.12), probability: new Array(16).fill(0.4), duration: new Array(16).fill(0.1), adsr: { attack: 0.005, decay: 0.06, sustain: 0.0, release: 0.12 } }
    ]
  },
  {
    name: "Music Box",
    description: "Delicate plucked notes reminiscent of a vintage music box.",
    bpm: 108,
    voices: [
      { name: "Melody", type: "sine", steps: [true, false, true, false, true, false, false, true, false, true, false, true, false, false, true, false], pitch: [72, 72, 76, 76, 79, 79, 79, 84, 84, 81, 81, 79, 79, 79, 76, 76], volume: [0.4, 0.35, 0.38, 0.35, 0.4, 0.35, 0.35, 0.42, 0.38, 0.38, 0.35, 0.4, 0.35, 0.35, 0.38, 0.35], probability: new Array(16).fill(0.9), duration: new Array(16).fill(0.2), adsr: { attack: 0.005, decay: 0.2, sustain: 0.05, release: 0.4 } },
      { name: "Counter", type: "sine", steps: [false, true, false, false, false, true, false, false, false, false, true, false, false, true, false, false], pitch: [67, 64, 67, 67, 67, 69, 67, 67, 67, 67, 72, 67, 67, 69, 67, 67], volume: new Array(16).fill(0.25), probability: new Array(16).fill(0.7), duration: new Array(16).fill(0.18), adsr: { attack: 0.005, decay: 0.15, sustain: 0.05, release: 0.3 } },
      { name: "Bass", type: "triangle", steps: [true, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false], pitch: [48, 48, 48, 48, 48, 48, 48, 48, 52, 52, 52, 52, 52, 52, 52, 52], volume: new Array(16).fill(0.3), probability: new Array(16).fill(1.0), duration: new Array(16).fill(0.4), adsr: { attack: 0.03, decay: 0.25, sustain: 0.2, release: 0.3 } },
      { name: "Sparkle", type: "sine", steps: [false, false, false, false, false, false, true, false, false, false, false, false, false, false, true, false], pitch: new Array(16).fill(96), volume: new Array(16).fill(0.08), probability: new Array(16).fill(0.45), duration: new Array(16).fill(0.08), adsr: { attack: 0.002, decay: 0.06, sustain: 0.0, release: 0.15 } }
    ]
  },
  {
    name: "Starlight Drift",
    description: "Slow, evolving tones that shimmer like distant stars.",
    bpm: 65,
    voices: [
      { name: "Deep", type: "sine", steps: [true, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false], pitch: new Array(16).fill(36), volume: new Array(16).fill(0.45), probability: new Array(16).fill(1.0), duration: new Array(16).fill(3.0), adsr: { attack: 1.5, decay: 1.0, sustain: 0.6, release: 2.0 } },
      { name: "Tone 1", type: "sine", steps: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false], pitch: [55, 55, 55, 55, 55, 55, 55, 55, 57, 57, 57, 57, 57, 57, 57, 57], volume: new Array(16).fill(0.3), probability: new Array(16).fill(0.8), duration: new Array(16).fill(2.0), adsr: { attack: 1.0, decay: 0.8, sustain: 0.5, release: 1.5 } },
      { name: "Tone 2", type: "triangle", steps: [false, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false], pitch: [67, 67, 67, 67, 67, 67, 67, 67, 69, 69, 69, 69, 69, 69, 69, 69], volume: new Array(16).fill(0.2), probability: new Array(16).fill(0.6), duration: new Array(16).fill(1.5), adsr: { attack: 0.8, decay: 0.6, sustain: 0.4, release: 1.2 } },
      { name: "Star", type: "sine", steps: [false, false, true, false, false, false, false, true, false, false, false, true, false, false, true, false], pitch: [84, 84, 88, 84, 84, 84, 84, 91, 84, 84, 84, 86, 84, 84, 93, 84], volume: new Array(16).fill(0.1), probability: new Array(16).fill(0.35), duration: new Array(16).fill(0.2), adsr: { attack: 0.01, decay: 0.15, sustain: 0.0, release: 0.3 } }
    ]
  }
];

// The menus' lists: the plain presets, then the Rack's.
const DRONES: DronePreset[] = [...DRONE_PRESETS, ...RACK_DRONES];
const SEQUENCES: SequencerPreset[] = [...SEQUENCER_PRESETS, ...RACK_SEQUENCES];

interface PixelData {
  r: number;
  g: number;
  b: number;
  h: number;
  s: number;
  l: number;
  brightness: number;
}

// --- Helper Functions ---

const _distortionCurveCache = new Map<string, Float32Array>();
// Warm tanh-based distortion curve — naturally bounded to [-1, 1], no clipping
function makeDistortionCurve(amount: number) {
  const k = typeof amount === 'number' ? amount : 2;
  const key = k.toFixed(2);
  if (_distortionCurveCache.has(key)) return _distortionCurveCache.get(key)!;
  const n_samples = 8192;
  const curve = new Float32Array(n_samples);
  for (let i = 0; i < n_samples; ++i) {
    const x = (i * 2) / n_samples - 1;
    curve[i] = Math.tanh(k * x);
  }
  _distortionCurveCache.set(key, curve);
  return curve;
}

// --- Components ---

export default function App() {
  // State
  const [image, setImage] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  useObjectUrlCleanup(image);
  useObjectUrlCleanup(videoUrl);
  const [mediaType, setMediaType] = useState<'image' | 'video'>('image');
  const [isPlaying, setIsPlaying] = useState(false);
  // The audio context's state, shown when it stops behind the player's back (PLAN 8).
  const [audioState, setAudioState] = useState<AudioRunState>('none');
  const [isMuted, setIsMuted] = useState(false);
  const [scanTime, setScanTime] = useState(0);
  const scanTimeRef = useRef(0);
  const phaseRef = useRef<HTMLSpanElement>(null);
  const [volume, setVolume] = useState(0.5);
  const volumeRef = useRef(0.5);
  const [synthMatrixVolume, setSynthMatrixVolume] = useState(0.8);
  const [showSettings, setShowSettings] = useState(false);
  const [showDroneModule, setShowDroneModule] = useState(false);
  const [showSequencerModule, setShowSequencerModule] = useState(false);
  const [showMixer, setShowMixer] = useState(false);
  const [masterReverbSend, setMasterReverbSend] = useState(0);
  const [masterCompression, setMasterCompression] = useState(0);
  const [masterSaturation, setMasterSaturation] = useState(0);
  const [masterFilterCutoff, setMasterFilterCutoff] = useState(1); // 0-1 normalized, 1 = fully open
  const [showVisualsModule, setShowVisualsModule] = useState(false);
  const [isPerformanceMode, setIsPerformanceMode] = useState(() => {
    // Auto-detect weak devices on mount
    if (typeof navigator !== 'undefined') {
      const cores = navigator.hardwareConcurrency || 2;
      const memory = (navigator as any).deviceMemory || 4;
      const isMobile = /Android|iPhone|iPad|iPod|Opera Mini|IEMobile/i.test(navigator.userAgent);
      if (cores <= 2 || memory <= 2 || isMobile) return true;
    }
    return false;
  });
  const [isVisualsEnabled, setIsVisualsEnabled] = useState(true);
  const perfFrameCountRef = useRef(0);
  
  const closeAllPanels = () => {
    setShowMixer(false);
    setShowSettings(false);
    setShowDroneModule(false);
    setShowSequencerModule(false);
    setShowVisualsModule(false);
  };

  // Helper for performance mode panel positioning
  useEffect(() => watchHeaderHeight(), []);
  const getPerfOffset = (moduleIndex: number) => {
    if (!isPerformanceMode) return {};
    // Consistent spatial location: each module has its own fixed slot
    // 0: Mixer, 1: Matrix, 2: Drone, 3: Sequencer, 4: Visuals
    return { 
      right: `calc(1rem + ${moduleIndex * 270}px)`, 
      width: '260px',
      top: 'calc(var(--header-h, 64px) + 8px)' // Below the header, however many rows it wraps to
    };
  };
  const [isSynthMatrixEnabled, setIsSynthMatrixEnabled] = useState(true);
  const [showManual, setShowManual] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isGeneratingArt, setIsGeneratingArt] = useState(false);
  
  // Visual Settings State
  const [visualColorMode, setVisualColorMode] = useState<'preset' | 'auto'>('preset');
  const [visualPalette, setVisualPalette] = useState<string[]>(['#ff3b30', '#ffffff', '#007aff']);
  const [visualPaletteName, setVisualPaletteName] = useState<string>('');
  const [visualBackgroundFilter, setVisualBackgroundFilter] = useState<BackgroundFilterId>('none');
  const [autoPalette, setAutoPalette] = useState<string[]>([]);
  const autoPaletteFrameCountRef = useRef(0);

  const [enabledVoices, setEnabledVoices] = useState<boolean[]>(new Array(SAMPLE_POINTS).fill(true));
  // 4 or 8 voices have switches of their own, so going back to 16 finds the patch's as they were.
  const [voiceCount, setVoiceCount] = useState<VoiceCount>(16);
  const [fewVoicesOn, setFewVoicesOn] = useState<boolean[]>(new Array(FEW_MAX).fill(true));
  const voicesOn = voiceCount === 16 ? enabledVoices : fewVoicesOn.slice(0, voiceCount);
  const [playOnChange, setPlayOnChange] = useState(false);
  const [changeAmount, setChangeAmount] = useState(CHANGE_RANGE.usual);
  const [error, setError] = useState<string | null>(null);
  const [baseFreq, setBaseFreq] = useState(110);
  const [freqRange, setFreqRange] = useState(880);
  const [freqMod, setFreqMod] = useState(200);
  const [ampMod, setAmpMod] = useState(1.0);
  const [cutoffMod, setCutoffMod] = useState(4000);
  const [qMod, setQMod] = useState(15);
  const [scanSpeed, setScanSpeed] = useState(1);
  const [voiceWaveShapes, setVoiceWaveShapes] = useState<WaveOption[]>(
    new Array(SAMPLE_POINTS).fill('auto')
  );
  const [formulaX, setFormulaX] = useState(SCAN_PRESETS[0].formulaX);
  const [formulaY, setFormulaY] = useState(SCAN_PRESETS[0].formulaY);
  const [activePreset, setActivePreset] = useState(0);
  const [scanCenterX, setScanCenterX] = useState(0.5);
  const [scanCenterY, setScanCenterY] = useState(0.5);
  const [scanScale, setScanScale] = useState(1.0);
  const [scanPointSize, setScanPointSize] = useState(1);
  const [triggerThreshold, setTriggerThreshold] = useState(0.1);
  const [adsr, setAdsr] = useState<{attack: number, decay: number, sustain: number, release: number}[]>(
    new Array(SAMPLE_POINTS).fill(null).map(() => ({
      attack: 0.1,
      decay: 0.2,
      sustain: 0.5,
      release: 0.8
    }))
  );

  const [voiceMappings, setVoiceMappings] = useState<Record<SoundParam, ImageTrait>[]>(
    new Array(SAMPLE_POINTS).fill(null).map(() => ({ ...CLASSIC_MAPPING }))
  );
  
  const [selectedVoice, setSelectedVoice] = useState<number>(0);
  const [activePatch, setActivePatch] = useState<number | null>(null);
  const [activeDronePatch, setActiveDronePatch] = useState<number | null>(null);

  // Drone & Sequence Module State
  const [isDroneEnabled, setIsDroneEnabled] = useState(false);
  const [droneMasterVolume, setDroneMasterVolume] = useState(0.5);
  const [droneFilterCutoff, setDroneFilterCutoff] = useState(2000);
  const [droneFilterResonance, setDroneFilterResonance] = useState(1);
  const [droneSpread, setDroneSpread] = useState(0.1);
  const [droneLfoFreq, setDroneLfoFreq] = useState(0.5);
  const [droneLfoAmount, setDroneLfoAmount] = useState(0);
  const [droneLfoTarget, setDroneLfoTarget] = useState<'cutoff' | 'pan' | 'volume' | 'spread' | 'resonance'>('cutoff');
  const [droneSaturation, setDroneSaturation] = useState(0);
  const [droneReverbSend, setDroneReverbSend] = useState(0);
  const [droneSubAmount, setDroneSubAmount] = useState(0);
  const [droneVoices, setDroneVoices] = useState<DroneVoice[]>(
    new Array(4).fill(null).map((_, i) => ({
      type: 'sine',
      freq: 55 * (i + 1),
      volume: 0.5,
      detune: 0,
      pan: (i % 2 === 0 ? -0.5 : 0.5),
      adsr: { attack: 0.1, decay: 0.2, sustain: 0.7, release: 1.0 }
    }))
  );

  const [isDroneSequencerEnabled, setIsDroneSequencerEnabled] = useState(false);
  const [droneSequencerBpm, setDroneSequencerBpm] = useState(120);
  const [droneSequencerSwing, setDroneSequencerSwing] = useState(0);
  const [droneSequencerLinkToMatrix, setDroneSequencerLinkToMatrix] = useState(false);
  const [droneSequencerVoices, setDroneSequencerVoices] = useState<SeqVoice[]>(
    ['Lead', 'Bass', 'Pad', 'Perc'].map((name, i) => ({
      name,
      type: i === 3 ? 'auto' : 'sine',
      steps: new Array(16).fill(false),
      probability: new Array(16).fill(1.0),
      duration: new Array(16).fill(0.5),
      pitch: new Array(16).fill(60), // MIDI note
      volume: new Array(16).fill(0.5),
      adsr: { attack: 0.01, decay: 0.1, sustain: 0.5, release: 0.2 }
    }))
  );
  const droneSequencerVoicesRefState = useRef(droneSequencerVoices);
  useEffect(() => {
    droneSequencerVoicesRefState.current = droneSequencerVoices;
  }, [droneSequencerVoices]);

  const [droneSequencerMasterVolumes, setDroneSequencerMasterVolumes] = useState<number[]>([0.8, 0.8, 0.8, 0.8]);
  const droneSequencerMasterVolumesRef = useRef(droneSequencerMasterVolumes);
  useEffect(() => {
    droneSequencerMasterVolumesRef.current = droneSequencerMasterVolumes;
  }, [droneSequencerMasterVolumes]);

  const [isSequencerGenerative, setIsSequencerGenerative] = useState(false);
  const [sequencerMutationRate, setSequencerMutationRate] = useState(0.05);
  const [currentDroneStep, setCurrentDroneStep] = useState(0);
  const [selectedDroneSequencerVoice, setSelectedDroneSequencerVoice] = useState(0);
  const [selectedDroneSequencerStep, setSelectedDroneSequencerStep] = useState(0);
  const [isDroneEvolving, setIsDroneEvolving] = useState(false);
  const [droneEvolutionAmount, setDroneEvolutionAmount] = useState(0.2);
  const [droneSequencerSyncToGlobal, setDroneSequencerSyncToGlobal] = useState(false);
  const [isScanSpeedSynced, setIsScanSpeedSynced] = useState(false);

  const [droneSequencerOverallVolume, setDroneSequencerOverallVolume] = useState(1.0);
  const droneSequencerOverallVolumeRef = useRef(droneSequencerOverallVolume);
  useEffect(() => {
    droneSequencerOverallVolumeRef.current = droneSequencerOverallVolume;
    if (droneSeqGainRef.current && audioContextRef.current) {
      droneSeqGainRef.current.gain.setTargetAtTime(droneSequencerOverallVolume, audioContextRef.current.currentTime, 0.05);
    }
  }, [droneSequencerOverallVolume]);
  const [isVisualsEvolving, setIsVisualsEvolving] = useState(false);
  const [visualsEvolutionAmount, setVisualsEvolutionAmount] = useState(0.3);
  const [isEvolutionLinked, setIsEvolutionLinked] = useState(false);

  const autoMix = () => {
    setVolume(0.8);
    setSynthMatrixVolume(0.7);
    setDroneMasterVolume(0.6);
    setDroneSequencerMasterVolumes([0.75, 0.75, 0.75, 0.75]);
    setDroneVoices(prev => prev.map(v => ({ ...v, volume: 0.5 })));
  };

  // Sequencer State
  const [isSequencerEnabled, setIsSequencerEnabled] = useState(false);
  const [bpm, setBpm] = useState(120);
  // The tempo the drone sequencer runs at, for its loop and for the step preview.
  const effectiveBpm = droneSequencerSyncToGlobal ? bpm : droneSequencerBpm;
  const [scaleName, setScaleName] = useState<keyof typeof SCALES>('Pentatonic Major');
  const [rootNoteIndex, setRootNoteIndex] = useState(0); // 0 = C
  const adjustedScale = useMemo(
    () => SCALES[scaleName].map(n => (n + rootNoteIndex) % 12).sort((a, b) => a - b),
    [scaleName, rootNoteIndex]
  );
  const [quantizeAmount, setQuantizeAmount] = useState(1.0);
  // Perceptual mapping (PLAN 16, 17): pitch in equal semitones, colour read in OKLab,
  // the scale able to snap the scanner on its own, and a glide for the free feel.
  const [pitchMode, setPitchMode] = useState<PitchMode>('octaves');
  const [hueWheel, setHueWheel] = useState<HueWheel>('even');
  const [colourMode, setColourMode] = useState<ColourMode>('oklab');
  const [isScaleLocked, setIsScaleLocked] = useState(false);
  const [glide, setGlide] = useState(0.05);
  const [pitchModSemis, setPitchModSemis] = useState(12);
  const hueStateRef = useRef<(number | null)[]>(new Array(SAMPLE_POINTS).fill(null));
  const pitchOffsetRef = useRef<(number | null)[]>(new Array(SAMPLE_POINTS).fill(null));
  const changeGateRef = useRef(new ChangeGate());
  const scannedCountRef = useRef<VoiceCount>(16);
  const [sequenceLength, setSequenceLength] = useState(32);
  const [mutationAmount, setMutationAmount] = useState(0.2);
  const [isEvolving, setIsEvolving] = useState(false);
  const [mouseInfluence, setMouseInfluence] = useState(0.5);

  // Chroma Console Effects State
  const [characterEffect, setCharacterEffect] = useState<CharacterEffect>('none');
  const [movementEffect, setMovementEffect] = useState<MovementEffect>('none');
  const [diffusionEffect, setDiffusionEffect] = useState<DiffusionEffect>('none');
  const [textureEffect, setTextureEffect] = useState<TextureEffect>('none');

  const [characterParams, setCharacterParams] = useState<EffectParams>({});
  const [movementParams, setMovementParams] = useState<EffectParams>({});
  const [diffusionParams, setDiffusionParams] = useState<EffectParams>({});
  const [textureParams, setTextureParams] = useState<EffectParams>({});

  // Drone Effects State
  const [droneCharacterEffect, setDroneCharacterEffect] = useState<CharacterEffect>('none');
  const [droneMovementEffect, setDroneMovementEffect] = useState<MovementEffect>('none');
  const [droneDiffusionEffect, setDroneDiffusionEffect] = useState<DiffusionEffect>('none');
  const [droneTextureEffect, setDroneTextureEffect] = useState<TextureEffect>('none');
  const [droneCharacterParams, setDroneCharacterParams] = useState<EffectParams>({});
  const [droneMovementParams, setDroneMovementParams] = useState<EffectParams>({});
  const [droneDiffusionParams, setDroneDiffusionParams] = useState<EffectParams>({});
  const [droneTextureParams, setDroneTextureParams] = useState<EffectParams>({});

  // Sequencer Effects State
  const [seqCharacterEffect, setSeqCharacterEffect] = useState<CharacterEffect>('none');
  const [seqMovementEffect, setSeqMovementEffect] = useState<MovementEffect>('none');
  const [seqDiffusionEffect, setSeqDiffusionEffect] = useState<DiffusionEffect>('none');
  const [seqTextureEffect, setSeqTextureEffect] = useState<TextureEffect>('none');
  const [seqCharacterParams, setSeqCharacterParams] = useState<EffectParams>({});
  const [seqMovementParams, setSeqMovementParams] = useState<EffectParams>({});
  const [seqDiffusionParams, setSeqDiffusionParams] = useState<EffectParams>({});
  const [seqTextureParams, setSeqTextureParams] = useState<EffectParams>({});

  // Mapping presets (src/mapping, PLAN 14d) move these controls and can put them back.
  const mappingControls: MappingControls = {
    voiceMappings, pitchMode, hueWheel, baseFreq, freqRange, isScaleLocked,
    formulaX, formulaY, scanSpeed, isScanSpeedSynced, scanCenterX, scanCenterY, scanScale,
  };
  const [borrowed, setBorrowed] = useState<Borrowed | null>(null);
  const mappingPreset = activeMapping(mappingControls);
  const setMappingControls = (c: MappingControls) => {
    setVoiceMappings(c.voiceMappings); setPitchMode(c.pitchMode); setHueWheel(c.hueWheel);
    setBaseFreq(c.baseFreq); setFreqRange(c.freqRange); setIsScaleLocked(c.isScaleLocked);
    setFormulaX(c.formulaX); setFormulaY(c.formulaY); setScanSpeed(c.scanSpeed); setIsScanSpeedSynced(c.isScanSpeedSynced);
    setScanCenterX(c.scanCenterX); setScanCenterY(c.scanCenterY); setScanScale(c.scanScale);
    if (c.formulaX !== formulaX || c.formulaY !== formulaY) {
      setActivePreset(SCAN_PRESETS.findIndex(p => p.formulaX === c.formulaX && p.formulaY === c.formulaY));
    }
    hueStateRef.current.fill(null);
    pitchOffsetRef.current.fill(null);
  };
  /** Reset's mapping; the register it goes with is Reset's own. */
  const setDefaultMapping = useCallback(() => {
    setVoiceMappings(new Array(SAMPLE_POINTS).fill(null).map(() => ({ ...DEFAULT_MAPPING.mapping })));
    setPitchMode(DEFAULT_MAPPING.pitchMode);
    setHueWheel(DEFAULT_MAPPING.hueWheel);
    setIsScaleLocked(true);
    setBorrowed(null);
  }, []);

  const resetToDefaults = () => {
    setActivePatch(null);
    setBaseFreq(110);
    setFreqRange(880);
    setFreqMod(200);
    setDefaultMapping();
    setColourMode('oklab');
    setGlide(0.05);
    setPitchModSemis(12);
    setRack(null);
    setAmpMod(1.0);
    setCutoffMod(4000);
    setQMod(15);
    setScanSpeed(1);
    setVoiceWaveShapes(new Array(SAMPLE_POINTS).fill('auto'));
    setFormulaX(SCAN_PRESETS[0].formulaX);
    setFormulaY(SCAN_PRESETS[0].formulaY);
    setActivePreset(0);
    setScanCenterX(0.5);
    setScanCenterY(0.5);
    setScanScale(1.0);
    setTriggerThreshold(0.1);
    setAdsr(new Array(SAMPLE_POINTS).fill(null).map(() => ({
      attack: 0.1,
      decay: 0.2,
      sustain: 0.5,
      release: 0.8
    })));
    setEnabledVoices(new Array(SAMPLE_POINTS).fill(true));
    setVoiceCount(16);
    setFewVoicesOn(new Array(FEW_MAX).fill(true));
    setPlayOnChange(false);
    setChangeAmount(CHANGE_RANGE.usual);
    setCharacterEffect('none');
    setMovementEffect('none');
    setDiffusionEffect('none');
    setTextureEffect('none');
    setCharacterParams({});
    setMovementParams({});
    setDiffusionParams({});
    setTextureParams({});
  };

  const [videoDuration, setVideoDuration] = useState(0);
  const scanPointsRef = useRef<ScanPoint[]>([]);
  const [videoCurrentTime, setVideoCurrentTime] = useState(0);
  const [videoRange, setVideoRange] = useState<[number, number]>([0, 100]); // percentage
  const [isRecording, setIsRecording] = useState(false);
  const [recordingFrame, setRecordingFrame] = useState<{ w: number; h: number } | null>(null); // the shape being recorded, visuals only
  const [recordingMode, setRecordingMode] = useState<'audio' | 'video' | 'both'>('video');
  // Ids from recordingFormats.ts; a browser without the chosen one uses its first.
  const [audioFormat, setAudioFormat] = useState('wav');
  const [videoFormat, setVideoFormat] = useState('webm');
  const recordingFormats = useMemo(
    () => recordingMode === 'audio' ? audioFormats() : videoFormats(recordingMode === 'both'), [recordingMode]);
  const recordingFormat = pickFormat(recordingFormats, recordingMode === 'audio' ? audioFormat : videoFormat);
  const [recordingProblem, setRecordingProblem] = useState<string | null>(null);
  const [recordingQuality, setRecordingQuality] = useState<'studio' | 'high' | 'medium' | 'low'>('high');
  const [showRecordingSettings, setShowRecordingSettings] = useState(false);
  const [recordingProgress, setRecordingProgress] = useState(0);
  const [recordingResolution, setRecordingResolution] = useState<'720p' | '1080p' | '1440p' | '4k' | '1080v' | '1440v'>('1080p');
  const [recordingCapture, setRecordingCapture] = useState<'visualization' | 'full'>('visualization');
  const [recordingElapsed, setRecordingElapsed] = useState(0);
  const [isWebcamActive, setIsWebcamActive] = useState(false);
  const [isWebcamReady, setIsWebcamReady] = useState(false);
  const [isVideoAudioRouted, setIsVideoAudioRouted] = useState(false);

  // Refs
  const audioContextRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const oscillatorsRef = useRef<{ osc: OscillatorNode; gain: GainNode; envelope: GateEnvelope; filter: BiquadFilterNode; panner: StereoPannerNode }[]>([]);
  const noiseBufferRef = useRef<AudioBuffer | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const samplingCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const samplingCtxRef = useRef<CanvasRenderingContext2D | null>(null);
  const cachedImageDataRef = useRef<Uint8ClampedArray | null>(null);
  const cachedImageKeyRef = useRef<string | null>(null);
  const imageLoadsRef = useRef(0); // counts <img> loads: the cache key, in place of its address
  const voiceWaveStateRef = useRef<string[]>(new Array(SAMPLE_POINTS).fill(''));
  const visualsCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const requestRef = useRef<number | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const voiceStatesRef = useRef<boolean[]>(new Array(SAMPLE_POINTS).fill(false));
  const captureRef = useRef<Capture | null>(null);
  const startingCaptureRef = useRef(false);
  const audioStreamDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const recordingStartTimeRef = useRef<number>(0);
  const masterBusReverbRef = useRef<ConvolverNode | null>(null);
  const masterBusReverbWetRef = useRef<GainNode | null>(null);
  const masterBusReverbDryRef = useRef<GainNode | null>(null);
  const masterBusCompRef = useRef<DynamicsCompressorNode | null>(null);
  const masterBusSatRef = useRef<WaveShaperNode | null>(null);
  const masterBusSatGainRef = useRef<GainNode | null>(null);
  const masterBusFilterRef = useRef<BiquadFilterNode | null>(null);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const appContainerRef = useRef<HTMLDivElement | null>(null);
  const fullCaptureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const finalGainRef = useRef<GainNode | null>(null);
  const synthMatrixGainRef = useRef<GainNode | null>(null);
  // Headroom and loudness (PLAN 6, research S4)
  const outputStageRef = useRef<OutputStage | null>(null);
  const scannerLevelGainRef = useRef<GainNode | null>(null);
  const scannerLevelRef = useRef(0);
  const [loudnessContour, setLoudnessContour] = useState(LOUDNESS_CONTOUR_DEFAULT);
  const [autoLevel, setAutoLevel] = useState(true);
  // The Rack (PLAN 27): the scan points' second set of voices; null plays the oscillators.
  const [rack, setRack] = useState<RackSettings | null>(null);
  // The Rack's dials for the drone's and the sequencer's voices that play its instruments.
  const [droneRack, setDroneRack] = useState<RackDials>(DRONE_DIALS);
  const [seqRack, setSeqRack] = useState<RackDials>(SEQ_DIALS);
  const rackRef = useRef<Rack | null>(null);
  const rackSettingsRef = useRef(rack);
  useEffect(() => {
    rackSettingsRef.current = rack;
    rackRef.current?.set(rack);
  }, [rack]);
  useEffect(() => {
    if (!isPlaying || !isSynthMatrixEnabled) rackRef.current?.release();
  }, [isPlaying, isSynthMatrixEnabled]);
  const [limiterCeiling, setLimiterCeiling] = useState(CEILING_DB_DEFAULT);
  const limiterCeilingRef = useRef(limiterCeiling);
  useEffect(() => {
    limiterCeilingRef.current = limiterCeiling;
    outputStageRef.current?.setCeiling(limiterCeiling);
  }, [limiterCeiling]);
  const periodicWavesRef = useRef<Record<string, PeriodicWave>>({});
  const webcamVideoRef = useRef<HTMLVideoElement | null>(null);
  const webcamStreamRef = useRef<MediaStream | null>(null);
  useReleaseOnUnmount(audioContextRef, webcamStreamRef);
  const mousePosRef = useRef<{x: number, y: number} | null>(null);
  const mutationOffsetsRef = useRef<{x: number, y: number}[]>(new Array(SAMPLE_POINTS).fill({x: 0, y: 0}));
  const lastFrameTimeRef = useRef<number>(performance.now());
  const globalClockRef = useRef<number>(0);
  const droneEvolutionTimeRef = useRef<number>(0);
  const visualizerCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const applyPatch = useCallback((patchIdx: number) => {
    const patch = PATCHES[patchIdx];
    const s = patch.settings;
    setBaseFreq(s.baseFreq);
    setFreqRange(s.freqRange);
    setFreqMod(s.freqMod);
    setAmpMod(s.ampMod);
    setCutoffMod(s.cutoffMod);
    setQMod(s.qMod);
    setScanSpeed(s.scanSpeed);
    setScanScale(s.scanScale);
    setScanCenterX(s.scanCenterX);
    setScanCenterY(s.scanCenterY);
    setFormulaX(s.formulaX);
    setFormulaY(s.formulaY);
    setActivePreset(s.activePreset);
    setEnabledVoices(s.enabledVoices);
    const vs = s as { voiceCount?: VoiceCount; playOnChange?: boolean; changeAmount?: number };
    setVoiceCount(vs.voiceCount ?? 16);
    setFewVoicesOn(new Array(FEW_MAX).fill(true));
    setPlayOnChange(vs.playOnChange ?? false);
    setChangeAmount(vs.changeAmount ?? CHANGE_RANGE.usual);
    setIsSequencerEnabled(s.isSequencerEnabled);
    setBpm(s.bpm);
    setScaleName(s.scaleName);
    setRootNoteIndex(s.rootNoteIndex);
    setIsEvolving(s.isEvolving);
    setMutationAmount(s.mutationAmount);
    setSequenceLength(s.sequenceLength || 32);
    setQuantizeAmount(s.quantizeAmount || 1.0);
    const ps = s as { pitchMode?: PitchMode; colourMode?: ColourMode; scaleLock?: boolean; glide?: number; pitchModSemis?: number };
    setPitchMode(ps.pitchMode ?? 'octaves');
    setColourMode(ps.colourMode ?? 'oklab');
    setIsScaleLocked(ps.scaleLock ?? false);
    setGlide(ps.glide ?? 0.05);
    setPitchModSemis(ps.pitchModSemis ?? 12);
    const hs = s as { loudnessContour?: number; autoLevel?: boolean; triggerThreshold?: number };
    setLoudnessContour(hs.loudnessContour ?? LOUDNESS_CONTOUR_DEFAULT);
    setAutoLevel(hs.autoLevel ?? true);
    setTriggerThreshold(hs.triggerThreshold ?? 0.1);
    setRack((s as { rack?: RackSettings }).rack ?? null);
    hueStateRef.current.fill(null);
    pitchOffsetRef.current.fill(null);
    // Build the scanner's effects afresh. Two patches can share an effect type, and the
    // in-place update below only reaches some of an effect's settings.
    [characterNodesRef, movementNodesRef, diffusionNodesRef, textureNodesRef].forEach(r => {
      if (r.current) r.current.currentEffect = '';
    });
    setCharacterEffect(s.characterEffect);
    setMovementEffect(s.movementEffect);
    setDiffusionEffect(s.diffusionEffect);
    setTextureEffect(s.textureEffect);
    setCharacterParams(s.characterParams || amountToParams(s.characterEffect, (s as any).characterAmount ?? 0.5));
    setMovementParams(s.movementParams || amountToParams(s.movementEffect, (s as any).movementAmount ?? 0.5));
    setDiffusionParams(s.diffusionParams || amountToParams(s.diffusionEffect, (s as any).diffusionAmount ?? 0.5));
    setTextureParams(s.textureParams || amountToParams(s.textureEffect, (s as any).textureAmount ?? 0.5));
    if (s.adsr) {
      setAdsr(new Array(SAMPLE_POINTS).fill(null).map(() => ({ ...s.adsr })));
    }
    const pm = (patch as { mapping?: Partial<Record<SoundParam, ImageTrait>> }).mapping;
    setVoiceMappings(new Array(SAMPLE_POINTS).fill(null).map(() => ({ ...CLASSIC_MAPPING, ...pm })));
    setHueWheel('even');
    setBorrowed(null);
    // Disable drone and sequencer modules when switching scanner patches
    // so they don't bleed through as background noise
    setIsDroneEnabled(false);
    setIsDroneSequencerEnabled(false);
    trackPatchApplied(patchIdx, patch.name);
    setActivePatch(patchIdx);
  }, [setBaseFreq, setFreqRange, setFreqMod, setAmpMod, setCutoffMod, setQMod, setScanSpeed, setScanScale, setScanCenterX, setScanCenterY, setFormulaX, setFormulaY, setActivePreset, setEnabledVoices, setIsSequencerEnabled, setBpm, setScaleName, setRootNoteIndex, setIsEvolving, setMutationAmount, setSequenceLength, setQuantizeAmount, setCharacterEffect, setMovementEffect, setDiffusionEffect, setTextureEffect, setCharacterParams, setMovementParams, setDiffusionParams, setTextureParams, setAdsr, setVoiceMappings, setActivePatch, setIsDroneEnabled, setIsDroneSequencerEnabled]);

  const applyDronePatch = (patchIdx: number) => {
    const patch = DRONE_PATCHES[patchIdx];
    const s = patch.settings;
    setIsDroneEnabled(s.isDroneEnabled);
    setIsDroneSequencerEnabled(s.isDroneSequencerEnabled);
    setDroneMasterVolume(s.droneMasterVolume);
    setDroneFilterCutoff(s.droneFilterCutoff);
    setDroneFilterResonance(s.droneFilterResonance);
    setDroneVoices(s.droneVoices.map(v => ({ ...v, adsr: { ...v.adsr } })));
    setDroneSequencerBpm(s.droneSequencerBpm);
    setDroneSequencerLinkToMatrix(s.droneSequencerLinkToMatrix);
    
    // New parameters
    if (s.droneSpread !== undefined) setDroneSpread(s.droneSpread);
    if (s.droneLfoFreq !== undefined) setDroneLfoFreq(s.droneLfoFreq);
    if (s.droneLfoAmount !== undefined) setDroneLfoAmount(s.droneLfoAmount);
    if (s.droneLfoTarget !== undefined) setDroneLfoTarget(s.droneLfoTarget);
    if (s.droneSequencerSwing !== undefined) setDroneSequencerSwing(s.droneSequencerSwing);
    if (s.droneSaturation !== undefined) setDroneSaturation(s.droneSaturation);
    if (s.droneReverbSend !== undefined) setDroneReverbSend(s.droneReverbSend);
    if (s.droneSubAmount !== undefined) setDroneSubAmount(s.droneSubAmount);

    setDroneSequencerVoices(s.droneSequencerVoices.map(v => ({
      ...v,
      steps: [...v.steps],
      pitch: [...v.pitch],
      volume: [...v.volume],
      probability: v.probability ? [...v.probability] : new Array(16).fill(1.0),
      duration: v.duration ? [...v.duration] : new Array(16).fill(0.5),
      adsr: { ...v.adsr }
    })));
    trackDronePatchApplied(patchIdx);
    setActiveDronePatch(patchIdx);
    setActiveDronePreset(null);
  };

  const [activeDronePreset, setActiveDronePreset] = useState<number | null>(null);
  // Every preset at one level (levels.ts). A drone is a patch or a preset, whichever came last.
  const patchTrim = scannerTrim(activePatch === null ? undefined : PATCHES[activePatch]?.name);
  const droneLevel = droneMasterVolume * droneTrim(
    activeDronePreset !== null ? DRONES[activeDronePreset]?.name
      : activeDronePatch !== null ? DRONE_PATCHES[activeDronePatch]?.name : undefined);

  const applyDronePreset = (presetIdx: number) => {
    const preset = DRONES[presetIdx];
    setDroneFilterCutoff(preset.cutoff);
    setDroneFilterResonance(preset.resonance);
    setDroneSpread(preset.spread);
    // A Rack drone brings its own bass and room, so what was left on from before goes.
    if (preset.rack) { setDroneRack(preset.rack); setDroneSubAmount(0); setDroneReverbSend(0); }
    setDroneVoices(preset.voices.map(v => ({
      ...v,
      adsr: { ...v.adsr }
    })));
    if (preset.lfo) { setDroneLfoFreq(preset.lfo.freq); setDroneLfoAmount(preset.lfo.amount); setDroneLfoTarget(preset.lfo.target); }
    // An LFO that came with the last preset goes with it: a deep one would shut this one's filter.
    else if (activeDronePreset !== null && DRONES[activeDronePreset].lfo) setDroneLfoAmount(0);
    if (preset.saturation !== undefined) setDroneSaturation(preset.saturation);
    setIsDroneEnabled(true);
    setActiveDronePreset(presetIdx);
    setActiveDronePatch(null);
  };

  const [activeSequencerPreset, setActiveSequencerPreset] = useState<number | null>(null);

  const applySequencerPreset = (presetIdx: number) => {
    const preset = SEQUENCES[presetIdx];
    if (preset.rack) setSeqRack(preset.rack);
    setDroneSequencerBpm(preset.bpm);
    setDroneSequencerVoices(preset.voices.map(v => ({
      ...v,
      steps: [...v.steps],
      pitch: [...v.pitch],
      volume: [...v.volume],
      probability: v.probability ? [...v.probability] : new Array(16).fill(1.0),
      duration: v.duration ? [...v.duration] : new Array(16).fill(0.5),
      adsr: { ...v.adsr }
    })));
    setIsDroneSequencerEnabled(true);
    trackSeqPresetApplied(presetIdx);
    setActiveSequencerPreset(presetIdx);
  };

  // Chroma Console Nodes Refs
  const characterNodesRef = useRef<{ input: GainNode, output: GainNode, effectNodes: any[], currentEffect: string } | null>(null);
  const movementNodesRef = useRef<{ input: GainNode, output: GainNode, effectNodes: any[], currentEffect: string } | null>(null);
  const diffusionNodesRef = useRef<{ input: GainNode, output: GainNode, effectNodes: any[], currentEffect: string } | null>(null);
  const textureNodesRef = useRef<{ input: GainNode, output: GainNode, effectNodes: any[], currentEffect: string } | null>(null);
  
  // Drone Effects Refs
  const droneCharacterNodesRef = useRef<{ input: GainNode, output: GainNode, effectNodes: any[], currentEffect: string } | null>(null);
  const droneMovementNodesRef = useRef<{ input: GainNode, output: GainNode, effectNodes: any[], currentEffect: string } | null>(null);
  const droneDiffusionNodesRef = useRef<{ input: GainNode, output: GainNode, effectNodes: any[], currentEffect: string } | null>(null);
  const droneTextureNodesRef = useRef<{ input: GainNode, output: GainNode, effectNodes: any[], currentEffect: string } | null>(null);

  // Sequencer Effects Refs
  const seqCharacterNodesRef = useRef<{ input: GainNode, output: GainNode, effectNodes: any[], currentEffect: string } | null>(null);
  const seqMovementNodesRef = useRef<{ input: GainNode, output: GainNode, effectNodes: any[], currentEffect: string } | null>(null);
  const seqDiffusionNodesRef = useRef<{ input: GainNode, output: GainNode, effectNodes: any[], currentEffect: string } | null>(null);
  const seqTextureNodesRef = useRef<{ input: GainNode, output: GainNode, effectNodes: any[], currentEffect: string } | null>(null);

  const lfoRef = useRef<OscillatorNode | null>(null);
  const lfoGainRef = useRef<GainNode | null>(null);

    // Drone & Sequence Module Refs
    const droneOscillatorsRef = useRef<{ osc: OscillatorNode; gain: GainNode; envelope: DroneEnvelope; filter: BiquadFilterNode; panner: StereoPannerNode }[]>([]);
    const droneLfoRef = useRef<OscillatorNode | null>(null);
    const droneLfoGainRef = useRef<GainNode | null>(null);
    const droneSequencerVoicesRef = useRef<{ osc: OscillatorNode; gain: GainNode; filter: BiquadFilterNode; panner: StereoPannerNode }[]>([]);
    const droneUnitGainRef = useRef<GainNode | null>(null);
    const droneSeqGainRef = useRef<GainNode | null>(null);
    const droneOutputRef = useRef<DroneOutput | null>(null);
    const droneReverbRef = useRef<DroneReverb | null>(null);
    const droneRackRef = useRef<RackSection | null>(null);
    const seqRackRef = useRef<RackSection | null>(null);
    const droneSubOscillatorsRef = useRef<{ osc: OscillatorNode; gain: GainNode }[]>([]);
  const droneSequencerClockRef = useRef<number>(0);
  const droneSequencerLastStepRef = useRef<number>(-1);
  const droneSequencerSchedulerRef = useRef<StepScheduler | null>(null);
  const [scannerClock] = useState(() => new ScannerClock());
  const scanRef = useRef<(step?: ScannerStep) => boolean>(() => true);
  const frameRef = useRef<(step?: ScannerStep) => void>(() => {});
  const buildAudioGraphRef = useRef<(ctx: AudioContext) => void>(() => {});
  const isPlayingRef = useRef(false);
  isPlayingRef.current = isPlaying;

  // Builds the audio graph on a new context. It is a plain function made on every render
  // and kept in a ref, so it reads this render's settings: it used to be a useCallback
  // with no dependencies, which built the graph from the first render's (PLAN 8).
  buildAudioGraphRef.current = (ctx: AudioContext) => {
    if (!isBouncing()) trackSessionConfig(isPerformanceMode, SAMPLE_POINTS);

    const masterGain = ctx.createGain();
    const synthMatrixGain = ctx.createGain();
    const finalGain = ctx.createGain();
    const analyser = ctx.createAnalyser();
    
    // Chroma Console Chain
    const charIn = ctx.createGain();
    const charOut = ctx.createGain();
    const moveIn = ctx.createGain();
    const moveOut = ctx.createGain();
    const diffIn = ctx.createGain();
    const diffOut = ctx.createGain();
    const textIn = ctx.createGain();
    const textOut = ctx.createGain();

    synthMatrixGain.connect(charIn);
    charIn.connect(charOut);
    charOut.connect(moveIn);
    moveIn.connect(moveOut);
    moveOut.connect(diffIn);
    diffIn.connect(diffOut);
    diffOut.connect(textIn);
    textIn.connect(textOut);
    textOut.gain.value = patchTrim;
    textOut.connect(masterGain);
    // Output stage (PLAN 6): a real limiter, then a soft clip that never passes the ceiling.
    const outputStage = buildOutputStage(ctx, limiterCeilingRef.current);
    outputStageRef.current = outputStage;

    // === Master Bus Effects Chain ===
    // masterGain → busFilter → busSat → busComp → [reverbSend+dry] → finalGain

    // Master bus filter (lowpass, fully open by default)
    const busFilter = ctx.createBiquadFilter();
    busFilter.type = 'lowpass';
    busFilter.frequency.value = 20000; // fully open
    busFilter.Q.value = 0.7; // gentle slope
    masterBusFilterRef.current = busFilter;

    // Master bus saturation (bypass by default — tanh(1) = identity)
    const busSat = ctx.createWaveShaper();
    busSat.curve = makeDistortionCurve(1);
    busSat.oversample = '4x';
    const busSatPostGain = ctx.createGain();
    busSatPostGain.gain.value = 1;
    masterBusSatRef.current = busSat;
    masterBusSatGainRef.current = busSatPostGain;

    // Master bus glue compression (transparent by default)
    const busComp = ctx.createDynamicsCompressor();
    busComp.threshold.value = 0; // no compression by default
    busComp.knee.value = 30;
    busComp.ratio.value = 1; // 1:1 = no compression
    busComp.attack.value = 0.003;
    busComp.release.value = 0.25;
    masterBusCompRef.current = busComp;

    // Master bus reverb (convolution, silent by default)
    const busReverb = ctx.createConvolver();
    busReverb.buffer = generateReverbIR(ctx, 4, 1.2, 0.4); // 4s spacey reverb
    const busReverbWet = ctx.createGain();
    busReverbWet.gain.value = 0; // off by default
    const busReverbDry = ctx.createGain();
    busReverbDry.gain.value = 1;
    masterBusReverbRef.current = busReverb;
    masterBusReverbWetRef.current = busReverbWet;
    masterBusReverbDryRef.current = busReverbDry;

    // Wire: masterGain → busFilter → busSat → busSatPostGain → busComp → [reverb wet + dry] → finalGain
    masterGain.connect(busFilter);
    busFilter.connect(busSat);
    busSat.connect(busSatPostGain);
    busSatPostGain.connect(busComp);
    // Dry path
    busComp.connect(busReverbDry);
    busReverbDry.connect(finalGain);
    // Reverb send (parallel)
    // It is most of a bounce's work, and its send can't move during one: left out when off.
    if (!isBouncing() || masterReverbSend > 0) busComp.connect(busReverb);
    busReverb.connect(busReverbWet);
    busReverbWet.connect(finalGain);

    finalGain.connect(analyser);
    analyser.connect(outputStage.input);
    outputStage.output.connect(ctx.destination);

    analyser.fftSize = 256;
    masterGain.gain.value = volumeRef.current;
    finalGain.gain.value = isPlaying ? 1 : 0;

    // Drone Effects Chain
    const dCharIn = ctx.createGain();
    const dCharOut = ctx.createGain();
    const dMoveIn = ctx.createGain();
    const dMoveOut = ctx.createGain();
    const dDiffIn = ctx.createGain();
    const dDiffOut = ctx.createGain();
    const dTextIn = ctx.createGain();
    const dTextOut = ctx.createGain();

    // Sequencer Effects Chain
    const sCharIn = ctx.createGain();
    const sCharOut = ctx.createGain();
    const sMoveIn = ctx.createGain();
    const sMoveOut = ctx.createGain();
    const sDiffIn = ctx.createGain();
    const sDiffOut = ctx.createGain();
    const sTextIn = ctx.createGain();
    const sTextOut = ctx.createGain();

    characterNodesRef.current = { input: charIn, output: charOut, effectNodes: [], currentEffect: 'none' };
    movementNodesRef.current = { input: moveIn, output: moveOut, effectNodes: [], currentEffect: 'none' };
    diffusionNodesRef.current = { input: diffIn, output: diffOut, effectNodes: [], currentEffect: 'none' };
    textureNodesRef.current = { input: textIn, output: textOut, effectNodes: [], currentEffect: 'none' };

    droneCharacterNodesRef.current = { input: dCharIn, output: dCharOut, effectNodes: [], currentEffect: 'none' };
    droneMovementNodesRef.current = { input: dMoveIn, output: dMoveOut, effectNodes: [], currentEffect: 'none' };
    droneDiffusionNodesRef.current = { input: dDiffIn, output: dDiffOut, effectNodes: [], currentEffect: 'none' };
    droneTextureNodesRef.current = { input: dTextIn, output: dTextOut, effectNodes: [], currentEffect: 'none' };

    seqCharacterNodesRef.current = { input: sCharIn, output: sCharOut, effectNodes: [], currentEffect: 'none' };
    seqMovementNodesRef.current = { input: sMoveIn, output: sMoveOut, effectNodes: [], currentEffect: 'none' };
    seqDiffusionNodesRef.current = { input: sDiffIn, output: sDiffOut, effectNodes: [], currentEffect: 'none' };
    seqTextureNodesRef.current = { input: sTextIn, output: sTextOut, effectNodes: [], currentEffect: 'none' };

    // Initialize periodic waves
    Object.entries(WAVE_TABLES).forEach(([name, data]) => {
      periodicWavesRef.current[name] = ctx.createPeriodicWave(
        new Float32Array(data.real),
        new Float32Array(data.imag)
      );
    });
    Object.assign(periodicWavesRef.current, toneWaves(ctx));

    // An offline context has none, and nobody to record it (src/bounce).
    if (!isBouncing()) {
      const dest = ctx.createMediaStreamDestination();
      outputStage.output.connect(dest);
      audioStreamDestRef.current = dest;
    }

    masterGainRef.current = masterGain;
    synthMatrixGainRef.current = synthMatrixGain;
    finalGainRef.current = finalGain;
    analyserRef.current = analyser;

    // Create noise buffer
    const bufferSize = ctx.sampleRate * 2;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const output = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      output[i] = Math.random() * 2 - 1;
    }
    noiseBufferRef.current = noiseBuffer;

    // The scanner's level (S4): SCANNER_LEVEL / sqrt(voices sounding), set by the scan loop.
    const scannerLevelGain = ctx.createGain();
    scannerLevelGain.gain.value = voiceCountGain(1, true);
    const rack = new Rack(ctx, synthMatrixGain);
    rack.set(rackSettingsRef.current);
    rackRef.current = rack;
    scannerLevelGain.connect(rack.oscillators);
    scannerLevelGainRef.current = scannerLevelGain;

    // Create a bank of oscillators
    const newOscillators = [];
    for (let i = 0; i < SAMPLE_POINTS; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const envGain = ctx.createGain();
      const envelope = new GateEnvelope(envGain.gain);
      const filter = ctx.createBiquadFilter();
      const panner = ctx.createStereoPanner();

      osc.type = 'sine';
      gain.gain.value = 0;
      filter.type = 'lowpass';
      panner.pan.value = 0;

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(envGain);
      envGain.connect(panner);
      panner.connect(scannerLevelGain);

      osc.start();
      newOscillators.push({ osc, gain, envelope, filter, panner });
    }
    oscillatorsRef.current = newOscillators;

    // Initialize Drone Module
    const droneUnitGain = ctx.createGain();
    const droneSeqGain = ctx.createGain();
    
    droneUnitGain.gain.value = DRONE_DRIVE;
    droneSeqGain.gain.value = droneSequencerOverallVolumeRef.current;
    // The drone's saturation, then its volume and budget (PLAN 5).
    const droneOutput = buildDroneOutput(ctx, droneSaturation, droneLevel);
    // Bus budgets (PLAN 6): fixed trims so each bus's sliders keep their 0-100 % meaning.
    const seqTrim = ctx.createGain();
    seqTrim.gain.value = BUS_BUDGET.sequencer;

    // Drone Chain Connections
    droneUnitGain.connect(dCharIn);
    dCharIn.connect(dCharOut);
    dCharOut.connect(dMoveIn);
    dMoveIn.connect(dMoveOut);
    dMoveOut.connect(dDiffIn);
    dDiffIn.connect(dDiffOut);
    dDiffOut.connect(dTextIn);
    dTextIn.connect(dTextOut);
    dTextOut.connect(droneOutput.input);
    const droneRackSection = new RackSection(ctx);
    droneRackSection.output(droneOutput.output, masterGain);
    // Drone Reverb: a send after the drone's volume, so the tail follows it (PLAN 10).
    const droneReverb = buildDroneReverb(ctx, droneOutput.output, () => generateReverbIR(ctx, 4, 1.2, 0.4));
    droneReverb.output.connect(masterGain);
    droneReverb.setSend(droneReverbSend, ctx.currentTime);

    // Sequencer Chain Connections
    droneSeqGain.connect(seqTrim);
    seqTrim.connect(sCharIn);
    sCharIn.connect(sCharOut);
    sCharOut.connect(sMoveIn);
    sMoveIn.connect(sMoveOut);
    sMoveOut.connect(sDiffIn);
    sDiffIn.connect(sDiffOut);
    sDiffOut.connect(sTextIn);
    sTextIn.connect(sTextOut);
    const seqRackSection = new RackSection(ctx);
    seqRackSection.output(sTextOut, masterGain);

    droneUnitGainRef.current = droneUnitGain;
    droneSeqGainRef.current = droneSeqGain;
    droneOutputRef.current = droneOutput;
    droneReverbRef.current = droneReverb;
    droneRackRef.current = droneRackSection;
    seqRackRef.current = seqRackSection;

    const newDroneOscillators = [];
    const subEnvGains: GainNode[] = [];
    for (let i = 0; i < 4; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      const panner = ctx.createStereoPanner();
      // The voice's ADSR, shared by its sub-oscillator (PLAN 10).
      const envGain = ctx.createGain();
      const subEnvGain = ctx.createGain();
      const envelope = new DroneEnvelope([envGain.gain, subEnvGain.gain]);

      osc.type = oscillatorWave(droneVoices[i].type);
      osc.frequency.value = droneVoices[i].freq;
      osc.detune.value = droneVoices[i].detune;
      gain.gain.value = 0; // the voice's volume, set as it opens
      filter.type = 'lowpass';
      filter.frequency.value = droneFilterCutoff;
      filter.Q.value = droneFilterResonance;
      panner.pan.value = droneVoices[i].pan;

      droneRackSection.voice(i, osc, filter);
      filter.connect(gain);
      gain.connect(envGain);
      envGain.connect(panner);
      panner.connect(droneUnitGain);

      osc.start();
      newDroneOscillators.push({ osc, gain, envelope, filter, panner });
      subEnvGains.push(subEnvGain);
    }
    droneOscillatorsRef.current = newDroneOscillators;

    const newDroneSubOscillators = [];
    for (let i = 0; i < 4; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      
      osc.type = 'square';
      osc.frequency.value = droneVoices[i].freq / 2;
      gain.gain.value = 0;
      
      osc.connect(gain);
      gain.connect(subEnvGains[i]);
      subEnvGains[i].connect(droneUnitGain);
      osc.start();
      newDroneSubOscillators.push({ osc, gain });
    }
    droneSubOscillatorsRef.current = newDroneSubOscillators;
    
    // Initialize Drone LFO
    const droneLfo = ctx.createOscillator();
    const droneLfoGain = ctx.createGain();
    droneLfo.type = 'sine';
    droneLfo.frequency.value = droneLfoFreq;
    droneLfoGain.gain.value = droneLfoAmount;
    droneLfo.connect(droneLfoGain);
    droneLfo.start();
    droneLfoRef.current = droneLfo;
    droneLfoGainRef.current = droneLfoGain;

    // Initialize Drone Sequencer Voices
    const newSequencerVoices = [];
    for (let i = 0; i < 4; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      const panner = ctx.createStereoPanner();

      const vType = droneSequencerVoices[i].type;
      osc.type = vType === 'auto' ? (i === 3 ? 'square' : 'sine') : oscillatorWave(vType);
      gain.gain.value = 0;
      filter.type = 'lowpass';
      filter.frequency.value = 2000;
      panner.pan.value = (i % 2 === 0 ? -0.3 : 0.3);

      // A Rack voice has a filter of its own, so it skips the oscillator's.
      osc.connect(filter);
      seqRackSection.voice(i, filter, gain);
      gain.connect(panner);
      panner.connect(droneSeqGain);

      osc.start();
      newSequencerVoices.push({ osc, gain, filter, panner });
    }
    droneSequencerVoicesRef.current = newSequencerVoices;
  };

  // Starts the audio (PLAN 8, roadmap 1.02). Call it synchronously at the top of every
  // gesture handler that may make sound, before any await: browsers start or resume a
  // context only inside a user gesture. It makes the context and its graph the first
  // time, resumes one that is 'suspended' or iOS's 'interrupted', and from then on any
  // tap or key anywhere resumes it while the player expects sound.
  const ensureAudio = useCallback((): Promise<void> => {
    let ctx = audioContextRef.current;
    if (!ctx) {
      ctx = createAudioContext();
      // Set ref immediately to prevent multiple initializations
      audioContextRef.current = ctx;
      watchAudio(ctx, setAudioState, () => isPlayingRef.current);
      buildAudioGraphRef.current(ctx);
    }
    return resumeNow(ctx);
  }, []);
  const initAudio = ensureAudio;

  // Stops the sound the way the Stop button does: the effects that watch isPlaying fade
  // the master, the drone and the sequencer out. The oscillators keep running at gain 0,
  // because a stopped OscillatorNode can never start again and the graph is built only
  // once, with the context (PLAN 1, roadmap 1.03).
  const stopAllAudio = useCallback(() => {
    trackPlaybackStop();
    setIsPlaying(false);
  }, []);

  const handleReset = useCallback(() => {
    // Stop Audio
    stopAllAudio();
    setIsMuted(false);
    setVolume(0.5);
    setSynthMatrixVolume(0.8);
    
    // Reset Media
    if (isWebcamActive) {
      if (webcamStreamRef.current) {
        webcamStreamRef.current.getTracks().forEach(track => track.stop());
        webcamStreamRef.current = null;
      }
      setIsWebcamActive(false);
    }
    setImage(null);
    setVideoUrl(null);
    setMediaType('image');
    setIsLoaded(false);
    
    // Reset Modules
    setIsSynthMatrixEnabled(true);
    setIsDroneEnabled(false);
    setIsDroneSequencerEnabled(false);
    // The last patch's LFO and reverb used to play on in the next drone (PLAN 5, 10).
    setDroneLfoFreq(0.5);
    setDroneLfoAmount(0);
    setDroneLfoTarget('cutoff');
    setDroneReverbSend(0);
    setIsEvolving(false);
    // The drone keeps its voices through a Reset, so it keeps its patch, and that patch's level.
    setActivePatch(null);
    
    // Reset specific synth params to defaults
    setBaseFreq(110);
    setFreqRange(880);
    setFreqMod(200);
    setDefaultMapping();
    setColourMode('oklab');
    setGlide(0.05);
    setPitchModSemis(12);
    setAmpMod(1.0);
    setCutoffMod(4000);
    setQMod(15);
    setScanSpeed(1);
    setScanScale(1.0);
    setScanCenterX(0.5);
    setScanCenterY(0.5);
    
  }, [isWebcamActive, stopAllAudio, setDefaultMapping]);

  // Update Chroma Console Effects
  useEffect(() => {
    if (!audioContextRef.current) return;
    const ctx = audioContextRef.current;

    const updateModule = (
      moduleRef: MutableRefObject<{ input: GainNode, output: GainNode, effectNodes: any[], currentEffect: string } | null>,
      effect: string,
      params: EffectParams,
      type: 'character' | 'movement' | 'diffusion' | 'texture'
    ) => {
      const amount = Object.values(params)[0] ?? 0.5; // primary param for backward compat
      if (!moduleRef.current) return;
      const { input, output, effectNodes, currentEffect } = moduleRef.current;
      const before = lastEffectParams.get(moduleRef.current);
      lastEffectParams.set(moduleRef.current, params);

      // If effect type hasn't changed, just update parameters if possible
      if (currentEffect === effect && (effect === 'none' || (effectNodes.length > 0 && isPlaying))) {
        if (before === params) return; // another module's change ran this effect: leave this one's nodes alone
        try {
          moveEffect(ctx, effect, effectNodes, input, before ?? {}, params, { tanh: makeDistortionCurve, room: generateReverbIR });
        } catch (e) {
          console.warn("Error updating effect:", e);
        }
        return;
      }

      dropEffect(effectNodes);

      // Disconnect old nodes
      try {
        input.disconnect();
      } catch (e) {
        console.warn("Error disconnecting input:", e);
      }
      
      effectNodes.forEach(node => {
        try {
          if (node.disconnect) node.disconnect();
          if (node.stop) try { node.stop(); } catch(e) {}
          if (node.cleanup) node.cleanup();
        } catch (e) {
          console.warn("Error cleaning up node:", e);
        }
      });
      moduleRef.current.effectNodes = [];
      moduleRef.current.currentEffect = effect;

      if (effect === 'none' || !isPlaying) {
        try {
          input.connect(output);
        } catch (e) {
          console.error("Error connecting input to output:", e);
        }
        return;
      }

      const nodes: any[] = [];

      try {
        if (type === 'character') {
          if (effect === 'drive') {
            // Warm tube-like drive with tanh curve — oversampled for clean harmonics
            const driveAmt = params.drive ?? amount;
            const toneVal = params.tone ?? 0.7;
            const mixVal = params.mix ?? 1.0;
            const preGain = ctx.createGain();
            preGain.gain.value = 1 + driveAmt * 5;
            const shaper = ctx.createWaveShaper();
            shaper.curve = makeDistortionCurve(2 + driveAmt * 8);
            shaper.oversample = '4x';
            const postGain = ctx.createGain();
            postGain.gain.value = 0.7 / (1 + driveAmt * 2);
            // Add tone control (LP filter)
            const toneFilter = ctx.createBiquadFilter();
            toneFilter.type = 'lowpass';
            toneFilter.frequency.value = 1000 + toneVal * 10000;
            toneFilter.Q.value = 0.7;
            // Mix control
            const dry = ctx.createGain();
            dry.gain.value = 1 - mixVal;
            const wet = ctx.createGain();
            wet.gain.value = mixVal;
            input.connect(preGain); preGain.connect(shaper); shaper.connect(toneFilter); toneFilter.connect(postGain); postGain.connect(wet); wet.connect(output);
            input.connect(dry); dry.connect(output);
            nodes.push(preGain, shaper, toneFilter, postGain, dry, wet);
          } else if (effect === 'sweeten') {
            // Gentle compression + warmth + low-end presence
            const compAmt = params.compression ?? amount;
            const warmthVal = params.warmth ?? 0.3;
            const bassVal = params.bass ?? 0.4;
            const comp = ctx.createDynamicsCompressor();
            comp.threshold.value = -10 - compAmt * 20;
            comp.knee.value = 20;
            comp.ratio.value = 1.5 + compAmt * 3;
            comp.attack.value = 0.003;
            comp.release.value = 0.15;
            const filter = ctx.createBiquadFilter();
            filter.type = 'lowshelf';
            filter.frequency.value = 250;
            filter.gain.value = bassVal * 8;
            const shaper = ctx.createWaveShaper();
            shaper.curve = makeDistortionCurve(1 + warmthVal * 4);
            shaper.oversample = '4x';
            const postGain = ctx.createGain();
            postGain.gain.value = 0.85;
            input.connect(comp);
            comp.connect(filter);
            filter.connect(shaper);
            shaper.connect(postGain);
            postGain.connect(output);
            nodes.push(comp, filter, shaper, postGain);
          } else if (effect === 'fuzz') {
            // Heavy fuzz with post-filter to tame harshness
            const fuzzAmt = params.fuzz ?? amount;
            const toneVal = params.tone ?? 0.6;
            const mixVal = params.mix ?? 0.8;
            const preGain = ctx.createGain();
            preGain.gain.value = 1 + fuzzAmt * 3;
            const shaper = ctx.createWaveShaper();
            shaper.curve = makeDistortionCurve(5 + fuzzAmt * 25);
            shaper.oversample = '4x';
            const filter = ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.value = 1000 + toneVal * 9000;
            const postGain = ctx.createGain();
            postGain.gain.value = 0.5 / (1 + fuzzAmt);
            // Add mix
            const dry = ctx.createGain(); dry.gain.value = 1 - mixVal;
            const wetG = ctx.createGain(); wetG.gain.value = mixVal;
            input.connect(preGain);
            preGain.connect(shaper);
            shaper.connect(filter);
            filter.connect(postGain);
            postGain.connect(wetG); wetG.connect(output); input.connect(dry); dry.connect(output);
            nodes.push(preGain, shaper, filter, postGain, dry, wetG);
          } else if (effect === 'howl') {
            // Resonant filter fuzz — musical resonance, not screeching
            const driveAmt = params.drive ?? amount;
            const freqVal = params.frequency ?? 0.5;
            const resVal = params.resonance ?? 0.5;
            const shaper = ctx.createWaveShaper();
            shaper.curve = makeDistortionCurve(3 + driveAmt * 12);
            shaper.oversample = '4x';
            const filter = ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.value = 400 + freqVal * 2500;
            filter.Q.value = 2 + resVal * 10;
            const postGain = ctx.createGain();
            postGain.gain.value = 0.4 / (1 + resVal * 0.5);
            input.connect(shaper);
            shaper.connect(filter);
            filter.connect(postGain);
            postGain.connect(output);
            nodes.push(shaper, filter, postGain);
          } else if (effect === 'swell') {
            // Read by the interval below, so the sliders move them while playing.
            const swell = { attack: params.attack ?? amount, sustain: params.sustain ?? 0.7 };
            const swellGain = ctx.createGain();
            swellGain.gain.value = 0;
            const checkSwell = () => {
              const anyActive = voiceStatesRef.current.some(s => s);
              if (anyActive) {
                swellGain.gain.setTargetAtTime(swell.sustain, ctx.currentTime, 0.5 + (1 - swell.attack) * 2);
              } else {
                swellGain.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
              }
            };
            const stopChecking = every(100, checkSwell);
            input.connect(swellGain);
            swellGain.connect(output);
            nodes.push(swellGain, Object.assign(swell, { disconnect: () => {}, cleanup: stopChecking }));
          } else if (effect === 'crush') {
            // Bitcrusher with controlled gain — no double-waveshaper pileup
            const bitVal = params.bitDepth ?? amount;
            const satVal = params.saturation ?? 0.3;
            const mixVal = params.mix ?? 0.8;
            const shaper = ctx.createWaveShaper();
            const n = Math.floor(3 + (1 - bitVal) * 8);
            const curve = new Float32Array(8192);
            for (let i = 0; i < 8192; i++) {
              const x = (i * 2) / 8192 - 1;
              curve[i] = Math.round(x * n) / n;
            }
            shaper.curve = curve;
            shaper.oversample = '2x';
            // Light saturation before crush for warmth
            const sat = ctx.createWaveShaper();
            sat.curve = makeDistortionCurve(1 + satVal * 5);
            sat.oversample = '2x';
            const postGain = ctx.createGain();
            postGain.gain.value = 0.7;
            // Add mix
            const dry = ctx.createGain(); dry.gain.value = 1 - mixVal;
            const wetG = ctx.createGain(); wetG.gain.value = mixVal;
            input.connect(sat);
            sat.connect(shaper);
            shaper.connect(postGain);
            postGain.connect(wetG); wetG.connect(output);
            input.connect(dry); dry.connect(output);
            nodes.push(sat, shaper, postGain, dry, wetG);
          }
        } else if (type === 'movement') {
          if (effect === 'doubler') {
            nodes.push(...buildEffect(ctx, effect, params, input, output, noiseBufferRef.current));
          } else if (effect === 'vibrato') {
            const rateVal = params.rate ?? amount;
            const depthVal = params.depth ?? 0.5;
            const delay = ctx.createDelay();
            delay.delayTime.value = 0.005; // center delay
            const lfo = ctx.createOscillator();
            const lfoGain = ctx.createGain();
            lfo.frequency.value = 1 + rateVal * 6;
            lfoGain.gain.value = 0.001 + depthVal * 0.004;
            lfo.connect(lfoGain);
            lfoGain.connect(delay.delayTime);
            lfo.start();
            input.connect(delay);
            delay.connect(output);
            nodes.push(delay, lfo, lfoGain);
          } else if (effect === 'phaser') {
            // 8-stage phaser for lush, deep sweeps (was 4 stages)
            const rateVal = params.rate ?? amount;
            const depthVal = params.depth ?? 0.5;
            const fbVal = params.feedback ?? 0.4;
            const stages = 8;
            const allPasses = Array.from({ length: stages }, () => {
              const ap = ctx.createBiquadFilter();
              ap.type = 'allpass';
              ap.Q.value = 0.5 + depthVal * 2;
              return ap;
            });
            const lfo = ctx.createOscillator();
            const lfoGain = ctx.createGain();
            lfo.frequency.value = 0.1 + rateVal * 1.5;
            lfoGain.gain.value = 800 + depthVal * 2000;
            lfo.connect(lfoGain);
            // Feedback for resonance at notch frequencies
            const fbGain = ctx.createGain();
            fbGain.gain.value = fbVal * 0.5;
            allPasses.forEach((ap, i) => {
              lfoGain.connect(ap.frequency);
              if (i === 0) input.connect(ap);
              else allPasses[i-1].connect(ap);
            });
            allPasses[stages - 1].connect(fbGain);
            fbGain.connect(allPasses[0]);
            // Mix wet (phased) + dry for notch comb effect
            const dry = ctx.createGain();
            dry.gain.value = 0.5;
            const wet = ctx.createGain();
            wet.gain.value = 0.5;
            input.connect(dry);
            dry.connect(output);
            allPasses[stages - 1].connect(wet);
            wet.connect(output);
            lfo.start();
            nodes.push(...allPasses, lfo, lfoGain, fbGain, dry, wet);
          } else if (effect === 'tremolo') {
            const rateVal = params.rate ?? amount;
            const depthVal = params.depth ?? 0.5;
            const tremGain = ctx.createGain();
            const lfo = ctx.createOscillator();
            const lfoGain = ctx.createGain();
            lfo.frequency.value = 1 + rateVal * 10;
            lfoGain.gain.value = depthVal * 0.8;
            const offset = ctx.createConstantSource();
            offset.offset.value = 1 - depthVal * 0.8;
            offset.start();
            lfo.connect(lfoGain);
            lfoGain.connect(tremGain.gain);
            offset.connect(tremGain.gain);
            lfo.start();
            input.connect(tremGain);
            tremGain.connect(output);
            nodes.push(tremGain, lfo, lfoGain, offset);
          } else if (effect === 'pitch') {
            // Pitch shifting with smoother modulation
            const shiftVal = params.shift ?? amount;
            const mixVal = params.mix ?? 0.5;
            const delay = ctx.createDelay();
            const lfo = ctx.createOscillator();
            lfo.type = 'sawtooth';
            lfo.frequency.value = 5 + shiftVal * 40;
            const lfoGain = ctx.createGain();
            lfoGain.gain.value = 0.005 + shiftVal * 0.005;
            lfo.connect(lfoGain);
            lfoGain.connect(delay.delayTime);
            lfo.start();
            const dry = ctx.createGain();
            dry.gain.value = 1 - mixVal;
            const wet = ctx.createGain();
            wet.gain.value = mixVal;
            input.connect(dry);
            input.connect(delay);
            delay.connect(wet);
            dry.connect(output);
            wet.connect(output);
            nodes.push(delay, lfo, lfoGain, dry, wet);
          } else if (effect === 'vortex') {
            // Flanger with LP filter in feedback to prevent buildup
            const rateVal = params.rate ?? amount;
            const depthVal = params.depth ?? 0.5;
            const fbVal = params.feedback ?? 0.5;
            const delay = ctx.createDelay();
            delay.delayTime.value = 0.003;
            const feedback = ctx.createGain();
            feedback.gain.value = 0.3 + fbVal * 0.45;
            const fbFilter = ctx.createBiquadFilter();
            fbFilter.type = 'lowpass';
            fbFilter.frequency.value = 4000;
            const lfo = ctx.createOscillator();
            const lfoGain = ctx.createGain();
            lfo.frequency.value = 0.08 + rateVal * 0.4;
            lfoGain.gain.value = 0.001 + depthVal * 0.004;
            lfo.connect(lfoGain);
            lfoGain.connect(delay.delayTime);
            lfo.start();
            input.connect(delay);
            delay.connect(fbFilter);
            fbFilter.connect(feedback);
            feedback.connect(delay);
            const dry = ctx.createGain();
            dry.gain.value = 0.6;
            const wet = ctx.createGain();
            wet.gain.value = 0.4;
            input.connect(dry);
            delay.connect(wet);
            dry.connect(output);
            wet.connect(output);
            nodes.push(delay, feedback, fbFilter, lfo, lfoGain, dry, wet);
          }
        } else if (type === 'diffusion') {
          if (effect === 'cascade') {
            // Delay with HP+LP filtering in feedback loop to prevent muddy buildup
            const timeVal = params.time ?? amount;
            const fbAmt = params.feedback ?? 0.5;
            const toneVal = params.tone ?? 0.6;
            const delay = ctx.createDelay(5);
            delay.delayTime.value = 0.2 + timeVal * 0.6;
            const feedback = ctx.createGain();
            feedback.gain.value = 0.25 + fbAmt * 0.45;
            const fbLP = ctx.createBiquadFilter();
            fbLP.type = 'lowpass';
            fbLP.frequency.value = 5000 - toneVal * 2000;
            const fbHP = ctx.createBiquadFilter();
            fbHP.type = 'highpass';
            fbHP.frequency.value = 80 + toneVal * 100;
            input.connect(delay);
            delay.connect(fbLP);
            fbLP.connect(fbHP);
            fbHP.connect(feedback);
            feedback.connect(delay);
            const dry = ctx.createGain();
            dry.gain.value = 0.7;
            const wet = ctx.createGain();
            wet.gain.value = 0.5;
            input.connect(dry);
            dry.connect(output);
            delay.connect(wet);
            wet.connect(output);
            nodes.push(delay, feedback, fbLP, fbHP, dry, wet);
          } else if (effect === 'reels') {
            // Tape delay — LP+HP in feedback, subtle saturation, wow/flutter
            const timeVal = params.time ?? amount;
            const fbAmt = params.feedback ?? 0.5;
            const wowVal = params.wow ?? 0.4;
            const toneVal = params.tone ?? 0.6;
            const delay = ctx.createDelay(5);
            delay.delayTime.value = 0.15 + timeVal * 0.35;
            const feedback = ctx.createGain();
            feedback.gain.value = 0.3 + fbAmt * 0.4;
            // Tape-like filtering in feedback loop
            const fbLP = ctx.createBiquadFilter();
            fbLP.type = 'lowpass';
            fbLP.frequency.value = 3500 - toneVal * 1500;
            const fbHP = ctx.createBiquadFilter();
            fbHP.type = 'highpass';
            fbHP.frequency.value = 100;
            // Subtle tape saturation in feedback
            const fbSat = ctx.createWaveShaper();
            fbSat.curve = makeDistortionCurve(1.5 + toneVal * 2);
            fbSat.oversample = '2x';
            // Wow (slow pitch drift)
            const lfo = ctx.createOscillator();
            const lfoGain = ctx.createGain();
            lfo.frequency.value = 0.4 + wowVal * 1.2;
            lfoGain.gain.value = 0.001 + wowVal * 0.003;
            lfo.connect(lfoGain);
            lfoGain.connect(delay.delayTime);
            lfo.start();
            // Flutter (fast subtle warble)
            const flutter = ctx.createOscillator();
            const flutterGain = ctx.createGain();
            flutter.frequency.value = 4 + wowVal * 3;
            flutterGain.gain.value = 0.0002 + wowVal * 0.0003;
            flutter.connect(flutterGain);
            flutterGain.connect(delay.delayTime);
            flutter.start();
            input.connect(delay);
            delay.connect(fbLP);
            fbLP.connect(fbHP);
            fbHP.connect(fbSat);
            fbSat.connect(feedback);
            feedback.connect(delay);
            const dry = ctx.createGain();
            dry.gain.value = 0.65;
            const wet = ctx.createGain();
            wet.gain.value = 0.5;
            input.connect(dry);
            dry.connect(output);
            delay.connect(wet);
            wet.connect(output);
            nodes.push(delay, feedback, fbLP, fbHP, fbSat, lfo, lfoGain, flutter, flutterGain, dry, wet);
          } else if (effect === 'echo') {
            // Spacey echo — filtered feedback with slow modulation for psychedelic trails
            const timeVal = params.time ?? amount;
            const fbAmt = params.feedback ?? 0.5;
            const toneVal = params.tone ?? 0.6;
            const modVal = params.modulation ?? 0.3;
            const delay = ctx.createDelay(5);
            delay.delayTime.value = 0.15 + timeVal * 0.8;
            const feedback = ctx.createGain();
            feedback.gain.value = 0.3 + fbAmt * 0.45;
            const fbLP = ctx.createBiquadFilter();
            fbLP.type = 'lowpass';
            fbLP.frequency.value = 4000 - toneVal * 1500;
            const fbHP = ctx.createBiquadFilter();
            fbHP.type = 'highpass';
            fbHP.frequency.value = 120;
            // Slow LFO on delay time for pitch-drifting echoes
            const lfo = ctx.createOscillator();
            const lfoGain = ctx.createGain();
            lfo.frequency.value = 0.1 + modVal * 0.4;
            lfoGain.gain.value = 0.002 + modVal * 0.004;
            lfo.connect(lfoGain);
            lfoGain.connect(delay.delayTime);
            lfo.start();
            input.connect(delay);
            delay.connect(fbLP);
            fbLP.connect(fbHP);
            fbHP.connect(feedback);
            feedback.connect(delay);
            const dry = ctx.createGain();
            dry.gain.value = 0.65;
            const wet = ctx.createGain();
            wet.gain.value = 0.5;
            input.connect(dry);
            dry.connect(output);
            delay.connect(wet);
            wet.connect(output);
            nodes.push(delay, feedback, fbLP, fbHP, lfo, lfoGain, dry, wet);
          } else if (effect === 'space') {
            // Rich spacey reverb — long, frequency-dependent decay, pre-delay, shimmer
            const sizeVal = params.size ?? amount;
            const decayVal = params.decay ?? 0.5;
            const brightnessVal = params.brightness ?? 0.5;
            const mixVal = params.mix ?? 0.5;
            const predelayVal = params.predelay ?? 0.3;
            const reverbDuration = 2 + sizeVal * 6;
            const reverbDecay = 1.5 - decayVal * 0.7;
            const reverb = ctx.createConvolver();
            reverb.buffer = generateReverbIR(ctx, reverbDuration, reverbDecay, 0.4 + (1 - brightnessVal) * 0.3);
            // Pre-delay for spaciousness
            const preDelay = ctx.createDelay();
            preDelay.delayTime.value = 0.03 + predelayVal * 0.05;
            // HP filter before reverb to prevent low-end mud
            const reverbHP = ctx.createBiquadFilter();
            reverbHP.type = 'highpass';
            reverbHP.frequency.value = 150 + sizeVal * 100;
            // Wet/dry mix
            const dry = ctx.createGain();
            dry.gain.value = 1 - mixVal * 0.4;
            const wet = ctx.createGain();
            wet.gain.value = 0.3 + mixVal * 0.5;
            input.connect(reverbHP);
            reverbHP.connect(preDelay);
            preDelay.connect(reverb);
            reverb.connect(wet);
            wet.connect(output);
            input.connect(dry);
            dry.connect(output);
            nodes.push(reverb, preDelay, reverbHP, dry, wet);
          } else if (effect === 'collage') {
            nodes.push(...buildEffect(ctx, effect, params, input, output, noiseBufferRef.current));
          } else if (effect === 'reverse') {
            // Reverse swell effect using reversed impulse response
            const timeVal = params.time ?? amount;
            const mixVal = params.mix ?? 0.5;
            const reverb = ctx.createConvolver();
            reverb.buffer = reverseImpulse(ctx, 0.5 + timeVal * 2);
            const dry = ctx.createGain();
            dry.gain.value = 1 - mixVal * 0.4;
            const wet = ctx.createGain();
            wet.gain.value = 0.3 + mixVal * 0.4;
            input.connect(reverb);
            reverb.connect(wet);
            wet.connect(output);
            input.connect(dry);
            dry.connect(output);
            nodes.push(reverb, dry, wet);
          }
        } else if (type === 'texture') {
          if (effect === 'filter') {
            // Musical multi-mode filter with moderate resonance
            const cutoff = params.cutoff ?? amount;
            const res = params.resonance ?? 0.3;
            const mode = params.mode ?? 0.0;
            const filter = ctx.createBiquadFilter();
            filter.type = filterMode(mode);
            filter.frequency.value = filterCutoff(cutoff);
            filter.Q.value = 1 + res * 4;
            input.connect(filter);
            filter.connect(output);
            nodes.push(filter);
          } else if (effect === 'squash') {
            // Heavy compression with gentle saturation (no extreme clipping)
            const threshVal = params.threshold ?? amount;
            const ratioVal = params.ratio ?? 0.5;
            const attackVal = params.attack ?? 0.3;
            const releaseVal = params.release ?? 0.5;
            const comp = ctx.createDynamicsCompressor();
            comp.threshold.value = -30 - threshVal * 20;
            comp.knee.value = 10;
            comp.ratio.value = 4 + ratioVal * 12;
            comp.attack.value = 0.001 + attackVal * 0.01;
            comp.release.value = 0.05 + releaseVal * 0.15;
            const shaper = ctx.createWaveShaper();
            shaper.curve = makeDistortionCurve(1 + amount * 4); // gentle saturation (was amount*50!)
            shaper.oversample = '2x';
            const postGain = ctx.createGain();
            postGain.gain.value = 0.8;
            input.connect(comp);
            comp.connect(shaper);
            shaper.connect(postGain);
            postGain.connect(output);
            nodes.push(comp, shaper, postGain);
          } else if (effect === 'cassette') {
            nodes.push(...buildEffect(ctx, effect, params, input, output, noiseBufferRef.current));
          } else if (effect === 'broken') {
            nodes.push(...buildEffect(ctx, effect, params, input, output, noiseBufferRef.current));
          } else if (effect === 'interference') {
            // Filtered noise bed — atmospheric static
            const freqVal = params.frequency ?? amount;
            const amtVal = params.amount ?? 0.3;
            const noise = ctx.createBufferSource();
            noise.buffer = noiseBufferRef.current;
            noise.loop = true;
            const noiseGain = ctx.createGain();
            noiseGain.gain.value = 0.03 * amtVal;
            const filter = ctx.createBiquadFilter();
            filter.type = 'bandpass';
            filter.frequency.value = 2000 + freqVal * 2000;
            filter.Q.value = 1;
            noise.connect(filter);
            filter.connect(noiseGain);
            noiseGain.connect(output);
            noise.start();
            input.connect(output);
            nodes.push(noise, noiseGain, filter);
          } else if (effect === 'radio') {
            // Lo-fi AM radio with bandwidth limiting and subtle noise
            const bwVal = params.bandwidth ?? amount;
            const noiseVal = params.noise ?? 0.3;
            const crunchVal = params.crunch ?? 0.4;
            const filter = ctx.createBiquadFilter();
            filter.type = 'bandpass';
            filter.frequency.value = 800 + bwVal * 2000;
            filter.Q.value = 2 + bwVal * 3;
            const noise = ctx.createBufferSource();
            noise.buffer = noiseBufferRef.current;
            noise.loop = true;
            const noiseGain = ctx.createGain();
            noiseGain.gain.value = 0.015 * noiseVal;
            noise.connect(noiseGain);
            noiseGain.connect(output);
            noise.start();
            const shaper = ctx.createWaveShaper();
            const n = Math.floor(4 + (1 - crunchVal) * 12); // less extreme quantization
            const curve = new Float32Array(8192);
            for (let i = 0; i < 8192; i++) {
              const x = (i * 2) / 8192 - 1;
              curve[i] = Math.round(x * n) / n;
            }
            shaper.curve = curve;
            shaper.oversample = '2x';
            const postGain = ctx.createGain();
            postGain.gain.value = 0.75;
            input.connect(filter);
            filter.connect(shaper);
            shaper.connect(postGain);
            postGain.connect(output);
            nodes.push(filter, noise, noiseGain, shaper, postGain);
          }
        }
      } catch (e) {
        console.error("Error setting up effect:", e);
        input.connect(output);
      }

      moduleRef.current.effectNodes = nodes;
    };

    updateModule(characterNodesRef, characterEffect, characterParams, 'character');
    updateModule(movementNodesRef, movementEffect, movementParams, 'movement');
    updateModule(diffusionNodesRef, diffusionEffect, diffusionParams, 'diffusion');
    updateModule(textureNodesRef, textureEffect, textureParams, 'texture');

    // Drone Module Effects
    updateModule(droneCharacterNodesRef, droneCharacterEffect, droneCharacterParams, 'character');
    updateModule(droneMovementNodesRef, droneMovementEffect, droneMovementParams, 'movement');
    updateModule(droneDiffusionNodesRef, droneDiffusionEffect, droneDiffusionParams, 'diffusion');
    updateModule(droneTextureNodesRef, droneTextureEffect, droneTextureParams, 'texture');

    // Sequencer Module Effects
    updateModule(seqCharacterNodesRef, seqCharacterEffect, seqCharacterParams, 'character');
    updateModule(seqMovementNodesRef, seqMovementEffect, seqMovementParams, 'movement');
    updateModule(seqDiffusionNodesRef, seqDiffusionEffect, seqDiffusionParams, 'diffusion');
    updateModule(seqTextureNodesRef, seqTextureEffect, seqTextureParams, 'texture');

  }, [
    characterEffect, characterParams, movementEffect, movementParams, diffusionEffect, diffusionParams, textureEffect, textureParams,
    droneCharacterEffect, droneCharacterParams, droneMovementEffect, droneMovementParams, droneDiffusionEffect, droneDiffusionParams, droneTextureEffect, droneTextureParams,
    seqCharacterEffect, seqCharacterParams, seqMovementEffect, seqMovementParams, seqDiffusionEffect, seqDiffusionParams, seqTextureEffect, seqTextureParams,
    isPlaying
  ]);

  // getAmountLabel removed — replaced by per-param labels from EFFECT_PARAMS

  const toggleWebcam = async () => {
    if (isWebcamActive) {
      if (webcamStreamRef.current) {
        webcamStreamRef.current.getTracks().forEach(track => track.stop());
        webcamStreamRef.current = null;
      }
      setIsWebcamActive(false);
      setIsWebcamReady(false);
      setMediaType('image');
      setIsLoaded(false);
    } else {
      // Start the audio inside the click: after the camera prompt the gesture is gone.
      void initAudio();
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        webcamStreamRef.current = stream;

        // Don't clear existing media yet — keep it visible as underlay
        // until the webcam video fires onPlaying, then we clear it
        setMediaType('video'); // Treat webcam as video for sampling
        setIsWebcamActive(true);
        setIsWebcamReady(false); // Will be set true when video produces frames
        trackWebcamActivated();
        setIsLoaded(true);
        setIsPlaying(true);
        // Invalidate cached canvas context since media source is changing
        samplingCtxRef.current = null;
      } catch (err) {
        console.error("Error accessing webcam:", err);
        alert("Could not access webcam. Please check permissions.");
      }
    }
  };

  // Sync webcam stream to video element
  useEffect(() => {
    if (isWebcamActive && webcamStreamRef.current && webcamVideoRef.current) {
      webcamVideoRef.current.srcObject = webcamStreamRef.current;
      webcamVideoRef.current.play().catch(err => console.error("Webcam play error:", err));
    }
  }, [isWebcamActive]);

  // Handle Media Upload
  const handleMediaUpload = (e: ChangeEvent<HTMLInputElement>) => {
    // Start the audio here, while the gesture may still count (PLAN 8).
    void initAudio();
    if (isWebcamActive) {
      toggleWebcam();
    }
    const file = e.target.files?.[0];
    if (file) {
      const isVideo = file.type.startsWith('video/');
      // An address for the file, not its contents as text (PLAN 10).
      const result = URL.createObjectURL(file);
      if (isVideo) {
        setVideoUrl(result);
        setImage(null);
        setMediaType('video');
      } else {
        setImage(result);
        setVideoUrl(null);
        setMediaType('image');
      }
      setVideoRange([0, 100]);
      setScanTime(0);
      scanTimeRef.current = 0;
      setIsPlaying(false);
      setIsLoaded(true);
      trackMediaLoaded(isVideo ? 'video' : 'image', 'upload');
    }
  };

  // Recording Compositing Loop — throttled to target FPS to avoid GPU overload
  useEffect(() => {
    if (!isRecording) return;

    const isFullCapture = recordingCapture === 'full';

    // For full-interface capture, getDisplayMedia handles everything — no compositing needed
    if (isFullCapture) return;

    // For visualization-only: composite onto the recording canvas
    if (!canvasRef.current) return;
    const recordingCanvas = canvasRef.current;
    const ctx = recordingCanvas.getContext('2d');
    if (!ctx) return;

    // Enable high-quality upscaling and configure context
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    let animationFrameId: number;
    const targetFPS = 30;
    const frameInterval = 1000 / targetFPS;
    let lastFrameTime = 0;

    const draw = (timestamp: number) => {
      animationFrameId = requestAnimationFrame(draw);

      // Throttle to target FPS
      const elapsed = timestamp - lastFrameTime;
      if (elapsed < frameInterval) return;
      lastFrameTime = timestamp - (elapsed % frameInterval);

      const cw = recordingCanvas.width;
      const ch = recordingCanvas.height;

      ctx.fillStyle = 'black';
      ctx.fillRect(0, 0, cw, ch);

      // Draw media source — use object-fit cover style for vertical recordings
      let source: HTMLImageElement | HTMLVideoElement | null = null;
      let srcW = 0, srcH = 0;
      let points = { x: 0, y: 0, w: cw, h: ch };
      if (mediaType === 'image' && imageRef.current) {
        source = imageRef.current;
        srcW = imageRef.current.naturalWidth || imageRef.current.width;
        srcH = imageRef.current.naturalHeight || imageRef.current.height;
      } else if (mediaType === 'video' && videoRef.current) {
        source = videoRef.current;
        srcW = videoRef.current.videoWidth || videoRef.current.width;
        srcH = videoRef.current.videoHeight || videoRef.current.height;
      } else if (isWebcamActive && webcamVideoRef.current) {
        source = webcamVideoRef.current;
        srcW = webcamVideoRef.current.videoWidth || webcamVideoRef.current.width;
        srcH = webcamVideoRef.current.videoHeight || webcamVideoRef.current.height;
      }

      if (source && srcW > 0 && srcH > 0) {
        // Cover-fit: fill canvas while maintaining aspect ratio
        const scale = Math.max(cw / srcW, ch / srcH);
        const drawW = srcW * scale;
        const drawH = srcH * scale;
        const offsetX = (cw - drawW) / 2;
        const offsetY = (ch - drawH) / 2;
        ctx.drawImage(source, offsetX, offsetY, drawW, drawH);
        points = pointsRect(source, srcW, srcH, { x: offsetX, y: offsetY, w: drawW, h: drawH });
      }

      // Overlay scan visuals
      if (visualsCanvasRef.current) {
        ctx.drawImage(visualsCanvasRef.current, points.x, points.y, points.w, points.h);
      }
    };
    animationFrameId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(animationFrameId);
  }, [isRecording, mediaType, recordingCapture, isWebcamActive]);

  // Resolution presets
  const getRecordingDimensions = (res: typeof recordingResolution) => {
    switch (res) {
      case '720p': return { w: 1280, h: 720 };
      case '1080p': return { w: 1920, h: 1080 };
      case '1440p': return { w: 2560, h: 1440 };
      case '4k': return { w: 3840, h: 2160 };
      case '1080v': return { w: 1080, h: 1920 }; // 9:16 vertical
      case '1440v': return { w: 1440, h: 2560 }; // 9:16 vertical
    }
  };

  const formatRecordingTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const recordingFailed = (problem: string, err?: unknown) => {
    console.error(problem, err);
    setRecordingProblem(problem);
    setShowRecordingSettings(true);
  };

  const startRecording = async () => {
    if (startingCaptureRef.current) return; // a second tap while the first is loading
    if (!audioStreamDestRef.current) {
      initAudio();
    }

    setRecordingProblem(null);
    setRecordingElapsed(0);
    if (!recordingFormat) {
      recordingFailed("This browser can't record this. Try Audio, or another browser.");
      return;
    }

    let stream: MediaStream;
    const isVideo = recordingMode === 'video' || recordingMode === 'both';
    const isAudio = recordingMode === 'audio' || recordingMode === 'both';
    const isFullCapture = recordingCapture === 'full';
    const { w: recW, h: recH } = getRecordingDimensions(recordingResolution);

    if (isVideo) {
      if (isFullCapture) {
        // Full interface capture via getDisplayMedia (screen capture)
        try {
          const displayStream = await navigator.mediaDevices.getDisplayMedia({
            video: { width: { ideal: recW }, height: { ideal: recH }, frameRate: { ideal: 30 } },
            audio: false
          });
          const tracks = [...displayStream.getTracks()];
          // Mix in our audio
          if (isAudio && audioStreamDestRef.current) {
            tracks.push(...audioStreamDestRef.current.stream.getTracks());
          }
          stream = new MediaStream(tracks);
          // Stop recording if user cancels the screen share
          displayStream.getVideoTracks()[0].addEventListener('ended', () => {
            stopRecording();
          });
        } catch (err) {
          console.error("Screen capture denied:", err);
          return;
        }
      } else if (canvasRef.current) {
        // Visualization-only: set canvas to chosen resolution
        canvasRef.current.width = recW;
        canvasRef.current.height = recH;
        const canvasStream = canvasRef.current.captureStream(30);
        const tracks = [...canvasStream.getTracks()];
        if (isAudio && audioStreamDestRef.current) {
          tracks.push(...audioStreamDestRef.current.stream.getTracks());
        }
        stream = new MediaStream(tracks);
      } else {
        stream = audioStreamDestRef.current!.stream;
      }
    } else {
      stream = audioStreamDestRef.current!.stream;
    }

    // Bitrate settings based on quality
    let audioBitrate = 320000;
    let videoBitrate = 5000000;

    switch (recordingQuality) {
      case 'studio':
        audioBitrate = 510000; // the most Opus takes
        videoBitrate = 15000000;
        break;
      case 'high':
        audioBitrate = 320000;
        videoBitrate = 8000000;
        break;
      case 'medium':
        audioBitrate = 192000;
        videoBitrate = 4000000;
        break;
      case 'low':
        audioBitrate = 96000;
        videoBitrate = 1500000;
        break;
    }

    const startTimer = () => {
      recordingStartTimeRef.current = Date.now();
      recordingTimerRef.current = setInterval(() => {
        setRecordingElapsed(Math.floor((Date.now() - recordingStartTimeRef.current) / 1000));
      }, 1000);
    };

    const stopTimer = () => {
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
      }
    };

    // Every recording ends here, however it was made.
    const finish = (file: Blob) => {
      stopTimer();
      captureRef.current = null;
      setIsRecording(false);
      setRecordingFrame(null);
      setRecordingElapsed(0);
      // Stop any display media tracks
      stream.getTracks().forEach(t => { if (t.readyState === 'live' && t.kind === 'video') t.stop(); });
      if (file.size > 0) downloadRecording(file);
      else recordingFailed('The browser recorded nothing. Try another format.');
    };

    startingCaptureRef.current = true;
    try {
      captureRef.current = recordingFormat.mimeType === null
        ? await startWavCapture(audioContextRef.current!, outputStageRef.current!.output, finish)
        : startMediaCapture(stream, {
            mimeType: recordingFormat.mimeType,
            audioBitsPerSecond: audioBitrate,
            videoBitsPerSecond: videoBitrate,
          }, finish);
      if (!isPlaying) setIsPlaying(true);
      setIsRecording(true);
      setRecordingFrame(isVideo && !isFullCapture ? { w: recW, h: recH } : null);
      trackRecordingStart(recordingMode, recordingQuality, recordingResolution, recordingCapture);
      startTimer();
    } catch (err) {
      stream.getVideoTracks().forEach(t => t.stop());
      recordingFailed('Recording could not start. Try another format.', err);
    } finally {
      startingCaptureRef.current = false;
    }
  };

  const stopRecording = () => {
    trackRecordingComplete(recordingElapsed, recordingMode);
    captureRef.current?.stop();
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
  };


  // Bouncing to WAV (PLAN 14e). Every ref the graph's builder fills has to be in graphRefs, or
  // the live app is left holding a finished render's node; check:bounce compares the two.
  const bounce = useBounce({
    graphRefs: [
      audioContextRef, outputStageRef, masterGainRef, synthMatrixGainRef, finalGainRef, analyserRef,
      masterBusFilterRef, masterBusSatRef, masterBusSatGainRef, masterBusCompRef, masterBusReverbRef,
      masterBusReverbWetRef, masterBusReverbDryRef, characterNodesRef, movementNodesRef, diffusionNodesRef,
      textureNodesRef, droneCharacterNodesRef, droneMovementNodesRef, droneDiffusionNodesRef,
      droneTextureNodesRef, seqCharacterNodesRef, seqMovementNodesRef, seqDiffusionNodesRef,
      seqTextureNodesRef, audioStreamDestRef, noiseBufferRef, scannerLevelGainRef, rackRef, oscillatorsRef,
      droneUnitGainRef, droneSeqGainRef, droneOutputRef, droneReverbRef, droneOscillatorsRef,
      droneSubOscillatorsRef, droneLfoRef, droneLfoGainRef, droneSequencerVoicesRef,
      droneRackRef, seqRackRef,
    ],
    startRefs: [
      [periodicWavesRef, () => ({})],
      [scanTimeRef, () => 0],
      [scannerLevelRef, () => 0],
      [voiceStatesRef, () => new Array(SAMPLE_POINTS).fill(false)],
      [voiceWaveStateRef, () => new Array(SAMPLE_POINTS).fill('')],
      [hueStateRef, () => new Array(SAMPLE_POINTS).fill(null)],
      [pitchOffsetRef, () => new Array(SAMPLE_POINTS).fill(null)],
      [changeGateRef, () => new ChangeGate()],
      [scannedCountRef, () => 16 as VoiceCount],
      [mutationOffsetsRef, () => new Array(SAMPLE_POINTS).fill({ x: 0, y: 0 })],
      [mousePosRef, () => null],
      [droneSequencerSchedulerRef, () => null],
      [droneSequencerLastStepRef, () => -1],
    ],
    prepare: (ctx) => prepareRack(ctx, [...droneVoices, ...droneSequencerVoices].map(v => v.type)),
    build: (ctx) => {
      // The builder and the engine use only what every context has, but for what isBouncing() skips.
      audioContextRef.current = ctx as unknown as AudioContext;
      buildAudioGraphRef.current(audioContextRef.current);
    },
    frame: (time) => frameRef.current({ time, seconds: FRAME }),
    isPlaying, setIsPlaying,
    borrowSettings: () => {
      scannerClock.reset();
      setIsMuted(false);
      return () => {
        scannerClock.reset();
        setIsMuted(isMuted);
        // What the evolutions and the generative sequencer move as they play.
        setScanSpeed(scanSpeed); setBaseFreq(baseFreq); setFreqRange(freqRange); setCutoffMod(cutoffMod);
        setScanScale(scanScale); setQuantizeAmount(quantizeAmount); setDroneFilterCutoff(droneFilterCutoff);
        setDroneSpread(droneSpread); setDroneLfoFreq(droneLfoFreq); setDroneVoices(droneVoices);
        setDroneSequencerVoices(droneSequencerVoices); setVisualPalette(visualPalette);
        setVisualBackgroundFilter(visualBackgroundFilter);
      };
    },
    onDone: (wav, seconds) => { downloadRecording(wav); trackBounce(seconds); },
  });

  // Generate hallucinogenic procedural art — no API key or cost required
  const generateProceduralArt = useCallback((size: number = 512): string => {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;
    const PI2 = Math.PI * 2;
    const rnd = Math.random;

    // Psychedelic palettes — saturated, neon, contrasting
    const palettes = [
      ['#ff0080', '#ff00ff', '#8000ff', '#0080ff', '#00ffff', '#00ff80'],
      ['#ff3300', '#ff9900', '#ffff00', '#33ff00', '#00ffcc', '#0033ff'],
      ['#ff006e', '#ff4dff', '#4dffff', '#ffff4d', '#ff4d4d', '#4dff4d'],
      ['#0affef', '#f72585', '#7209b7', '#3a86ff', '#ffbe0b', '#fb5607'],
      ['#39ff14', '#ff073a', '#0ff0fc', '#ff6eff', '#fff01f', '#ff6600'],
      ['#fe019a', '#bc13fe', '#05ffa1', '#01ff07', '#ffe800', '#ff6900'],
      ['#ff124f', '#ff00a0', '#fe75fe', '#7a04eb', '#120458', '#00d4ff'],
    ];
    const pal = palettes[Math.floor(rnd() * palettes.length)];
    const c0 = () => pal[Math.floor(rnd() * pal.length)];

    // Plasma field via pixel manipulation — pure hallucinogenic base
    const imgData = ctx.createImageData(size, size);
    const d = imgData.data;
    const seed = rnd() * 100;
    const f1 = 3 + rnd() * 8, f2 = 2 + rnd() * 6, f3 = 4 + rnd() * 10;
    const hueShift = rnd() * 360;
    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const nx = px / size, ny = py / size;
        // Plasma formula: sum of sines at different frequencies/angles
        const v = (
          Math.sin(nx * f1 + seed) +
          Math.sin(ny * f2 + seed * 0.7) +
          Math.sin((nx + ny) * f3 * 0.5 + seed * 1.3) +
          Math.sin(Math.sqrt(
            (nx - 0.5 + Math.sin(seed * 0.1) * 0.3) ** 2 +
            (ny - 0.5 + Math.cos(seed * 0.1) * 0.3) ** 2
          ) * f1 * 2.5 + seed)
        ) / 4; // -1 to 1
        const hue = ((v + 1) * 180 + hueShift) % 360;
        const sat = 0.8 + v * 0.2;
        const lit = 0.35 + Math.abs(v) * 0.35;
        // HSL to RGB inline
        const hh = hue / 60, q = lit < 0.5 ? lit * (1 + sat) : lit + sat - lit * sat;
        const pp = 2 * lit - q;
        const hue2rgb = (t: number) => {
          if (t < 0) t += 1; if (t > 1) t -= 1;
          if (t < 1/6) return pp + (q - pp) * 6 * t;
          if (t < 1/2) return q;
          if (t < 2/3) return pp + (q - pp) * (2/3 - t) * 6;
          return pp;
        };
        const i = (py * size + px) * 4;
        d[i]   = hue2rgb((hh + 2) / 6 % 1) * 255;
        d[i+1] = hue2rgb(hh / 6 % 1) * 255;
        d[i+2] = hue2rgb((hh - 2 + 6) / 6 % 1) * 255;
        d[i+3] = 255;
      }
    }
    ctx.putImageData(imgData, 0, 0);

    // Layer multiple psychedelic passes on top
    const style = Math.floor(rnd() * 6);
    ctx.globalCompositeOperation = 'screen';

    if (style === 0) {
      // Fractal spiral bursts
      for (let burst = 0; burst < 4 + Math.floor(rnd() * 4); burst++) {
        const cx = rnd() * size, cy = rnd() * size;
        const arms = 3 + Math.floor(rnd() * 7);
        const turns = 2 + rnd() * 5;
        const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, size * 0.5);
        grad.addColorStop(0, c0()); grad.addColorStop(0.5, c0()); grad.addColorStop(1, 'transparent');
        ctx.save();
        ctx.globalAlpha = 0.4 + rnd() * 0.4;
        for (let arm = 0; arm < arms; arm++) {
          ctx.beginPath();
          ctx.strokeStyle = c0();
          ctx.lineWidth = 1 + rnd() * 6;
          const steps = 300;
          for (let s = 0; s < steps; s++) {
            const t = s / steps;
            const angle = (arm / arms) * PI2 + t * PI2 * turns;
            const r = t * size * 0.48;
            const x = cx + Math.cos(angle) * r;
            const y = cy + Math.sin(angle) * r;
            s === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
        ctx.fillStyle = grad;
        ctx.globalAlpha = 0.15;
        ctx.fillRect(0, 0, size, size);
        ctx.restore();
      }

    } else if (style === 1) {
      // Interference rings — concentric ripple collision
      const numCenters = 3 + Math.floor(rnd() * 4);
      const centers = Array.from({length: numCenters}, () => ({x: rnd() * size, y: rnd() * size, f: 8 + rnd() * 30}));
      const imgData2 = ctx.createImageData(size, size);
      const d2 = imgData2.data;
      for (let py = 0; py < size; py++) {
        for (let px = 0; px < size; px++) {
          let v = 0;
          for (const ctr of centers) {
            const dist = Math.sqrt((px - ctr.x) ** 2 + (py - ctr.y) ** 2);
            v += Math.sin(dist / size * ctr.f * PI2);
          }
          v = (v / numCenters + 1) / 2;
          const hue = (v * 360 * 3 + hueShift) % 360;
          const i = (py * size + px) * 4;
          d2[i]   = Math.sin(hue / 360 * PI2) * 127 + 128;
          d2[i+1] = Math.sin((hue / 360 + 0.333) * PI2) * 127 + 128;
          d2[i+2] = Math.sin((hue / 360 + 0.667) * PI2) * 127 + 128;
          d2[i+3] = Math.floor(v * 180 + 40);
        }
      }
      ctx.putImageData(imgData2, 0, 0);

    } else if (style === 2) {
      // Kaleidoscope petals
      const segments = (2 + Math.floor(rnd() * 5)) * 2;
      const cx = size / 2, cy = size / 2;
      ctx.save();
      ctx.translate(cx, cy);
      for (let seg = 0; seg < segments; seg++) {
        ctx.save();
        ctx.rotate((seg / segments) * PI2);
        ctx.globalAlpha = 0.5 + rnd() * 0.4;
        for (let i = 0; i < 8 + Math.floor(rnd() * 12); i++) {
          const t = i / 12;
          const r1 = t * size * 0.5, r2 = (t + 0.1) * size * 0.5;
          const a1 = (PI2 / segments) * rnd(), a2 = a1 + (PI2 / segments) * (0.5 + rnd() * 0.5);
          const grad = ctx.createRadialGradient(0, 0, r1, 0, 0, r2);
          grad.addColorStop(0, c0()); grad.addColorStop(1, 'transparent');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.arc(0, 0, r2, a1, a2);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }
      ctx.restore();

    } else if (style === 3) {
      // Lissajous tunnel — overlapping parametric curves
      const freqs = [[3,2],[5,4],[7,6],[8,7],[5,3],[11,8]];
      const [fa, fb] = freqs[Math.floor(rnd() * freqs.length)];
      const layers = 18 + Math.floor(rnd() * 20);
      for (let l = 0; l < layers; l++) {
        const t = l / layers;
        const phase = rnd() * PI2;
        const r = (0.1 + t * 0.8) * size * 0.5;
        ctx.beginPath();
        ctx.strokeStyle = c0();
        ctx.lineWidth = 1 + (1 - t) * 8;
        ctx.globalAlpha = 0.25 + rnd() * 0.5;
        const steps = 500;
        for (let s = 0; s <= steps; s++) {
          const tt = (s / steps) * PI2;
          const x = size / 2 + Math.sin(fa * tt + phase) * r;
          const y = size / 2 + Math.sin(fb * tt) * r;
          s === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

    } else if (style === 4) {
      // Mandala — recursive petal rings
      const rings = 5 + Math.floor(rnd() * 5);
      const cx = size / 2, cy = size / 2;
      for (let ring = 1; ring <= rings; ring++) {
        const petals = ring * (3 + Math.floor(rnd() * 3));
        const r = (ring / rings) * size * 0.47;
        const petalR = r * 0.45;
        for (let p = 0; p < petals; p++) {
          const angle = (p / petals) * PI2;
          const px2 = cx + Math.cos(angle) * r;
          const py2 = cy + Math.sin(angle) * r;
          const grad = ctx.createRadialGradient(px2, py2, 0, px2, py2, petalR);
          grad.addColorStop(0, c0()); grad.addColorStop(0.6, c0()); grad.addColorStop(1, 'transparent');
          ctx.beginPath();
          ctx.fillStyle = grad;
          ctx.globalAlpha = 0.3 + rnd() * 0.45;
          ctx.arc(px2, py2, petalR, 0, PI2);
          ctx.fill();
        }
      }

    } else {
      // Wormhole — nested distorted ellipses zooming inward
      const cx = size * (0.3 + rnd() * 0.4), cy = size * (0.3 + rnd() * 0.4);
      const twist = (rnd() - 0.5) * 4;
      for (let i = 60; i > 0; i--) {
        const t = i / 60;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(t * twist);
        ctx.scale(1, 0.4 + rnd() * 0.6);
        const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, t * size * 0.5);
        grad.addColorStop(0, c0()); grad.addColorStop(1, 'transparent');
        ctx.strokeStyle = c0();
        ctx.lineWidth = 2 + rnd() * 8;
        ctx.globalAlpha = 0.2 + rnd() * 0.5;
        ctx.beginPath();
        ctx.arc(0, 0, t * size * 0.48, 0, PI2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Chromatic aberration overlay — splits RGB channels slightly for a trippy fringe
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.18;
    const aberrationCanvas = document.createElement('canvas');
    aberrationCanvas.width = size; aberrationCanvas.height = size;
    const aberCtx = aberrationCanvas.getContext('2d')!;
    aberCtx.drawImage(c, 0, 0);
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = 0.25;
    ctx.drawImage(aberrationCanvas, -4, 2);  // red shift
    ctx.globalAlpha = 0.25;
    ctx.drawImage(aberrationCanvas, 4, -2);  // blue shift

    // Vignette
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.55;
    const vig = ctx.createRadialGradient(size/2, size/2, size * 0.15, size/2, size/2, size * 0.75);
    vig.addColorStop(0, 'transparent');
    vig.addColorStop(1, '#000000');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, size, size);

    return c.toDataURL('image/png');
  }, []);

  const legend = useLegend();
  const isScannerHeard = isPlaying && isSynthMatrixEnabled && !isMuted;
  const firstRun = useFirstRun({ image, videoUrl, isPlaying, setIsPlaying });

  // What is remembered on the device between visits (roadmap 1.27). Presets are kept by
  // name, so one added to a list doesn't rename the ones after it.
  const patchNow: Patch = {
    baseFreq, freqRange, freqMod, pitchMode, hueWheel, colourMode, isScaleLocked, glide, pitchModSemis, ampMod,
    cutoffMod, qMod, scanSpeed, isScanSpeedSynced, voiceWaveShapes, formulaX, formulaY, scanCenterX,
    scanCenterY, scanScale, scanPointSize, triggerThreshold, adsr, voiceMappings, enabledVoices,
    voiceCount, fewVoicesOn, playOnChange, changeAmount,
    isSynthMatrixEnabled, synthMatrixVolume, loudnessContour, autoLevel, mouseInfluence, rack,
    isSequencerEnabled, bpm, scaleName, rootNoteIndex, quantizeAmount, sequenceLength, mutationAmount,
    isEvolving,
    characterEffect, movementEffect, diffusionEffect, textureEffect, characterParams, movementParams,
    diffusionParams, textureParams,
    isDroneEnabled, droneMasterVolume, droneFilterCutoff, droneFilterResonance, droneSpread,
    droneLfoFreq, droneLfoAmount, droneLfoTarget, droneSaturation, droneReverbSend, droneSubAmount,
    droneVoices, droneRack, isDroneEvolving, droneEvolutionAmount,
    droneCharacterEffect, droneMovementEffect, droneDiffusionEffect, droneTextureEffect,
    droneCharacterParams, droneMovementParams, droneDiffusionParams, droneTextureParams,
    isDroneSequencerEnabled, droneSequencerBpm, droneSequencerSwing, droneSequencerLinkToMatrix,
    droneSequencerSyncToGlobal, droneSequencerVoices, droneSequencerMasterVolumes,
    droneSequencerOverallVolume, seqRack, isSequencerGenerative, sequencerMutationRate,
    seqCharacterEffect, seqMovementEffect, seqDiffusionEffect, seqTextureEffect, seqCharacterParams,
    seqMovementParams, seqDiffusionParams, seqTextureParams,
    masterReverbSend, masterCompression, masterSaturation, masterFilterCutoff,
    visualColorMode, visualPalette, visualPaletteName, visualBackgroundFilter, isVisualsEvolving,
    visualsEvolutionAmount, isEvolutionLinked,
    scanPreset: SCAN_PRESETS[activePreset]?.name ?? null,
    patchName: activePatch === null ? null : PATCHES[activePatch]?.name ?? null,
    dronePatch: activeDronePatch === null ? null : DRONE_PATCHES[activeDronePatch]?.name ?? null,
    dronePreset: activeDronePreset === null ? null : DRONES[activeDronePreset]?.name ?? null,
    sequencerPreset: activeSequencerPreset === null ? null : SEQUENCES[activeSequencerPreset]?.name ?? null,
  };
  const settingsNow: Settings = {
    volume, limiterCeiling, isVisualsEnabled, recordingMode, audioFormat, videoFormat,
    recordingQuality, recordingResolution, recordingCapture,
  };
  const byName = (list: readonly { name: string }[], name: string | null) => {
    const at = list.findIndex(p => p.name === name);
    return at < 0 ? null : at;
  };
  const loadPatch = (saved: Partial<Patch>) => applyFields<Patch>(saved, {
    baseFreq: setBaseFreq, freqRange: setFreqRange, freqMod: setFreqMod, pitchMode: setPitchMode, hueWheel: setHueWheel,
    colourMode: setColourMode, isScaleLocked: setIsScaleLocked, glide: setGlide,
    pitchModSemis: setPitchModSemis, ampMod: setAmpMod, cutoffMod: setCutoffMod, qMod: setQMod,
    scanSpeed: setScanSpeed, isScanSpeedSynced: setIsScanSpeedSynced,
    voiceWaveShapes: setVoiceWaveShapes, formulaX: setFormulaX, formulaY: setFormulaY,
    scanCenterX: setScanCenterX, scanCenterY: setScanCenterY, scanScale: setScanScale,
    scanPointSize: setScanPointSize, triggerThreshold: setTriggerThreshold, adsr: setAdsr,
    voiceMappings: setVoiceMappings, enabledVoices: setEnabledVoices, voiceCount: setVoiceCount,
    fewVoicesOn: setFewVoicesOn, playOnChange: setPlayOnChange, changeAmount: setChangeAmount,
    isSynthMatrixEnabled: setIsSynthMatrixEnabled, synthMatrixVolume: setSynthMatrixVolume,
    loudnessContour: setLoudnessContour, autoLevel: setAutoLevel, mouseInfluence: setMouseInfluence,
    rack: setRack,
    isSequencerEnabled: setIsSequencerEnabled, bpm: setBpm, scaleName: setScaleName,
    rootNoteIndex: setRootNoteIndex, quantizeAmount: setQuantizeAmount,
    sequenceLength: setSequenceLength, mutationAmount: setMutationAmount, isEvolving: setIsEvolving,
    characterEffect: setCharacterEffect, movementEffect: setMovementEffect,
    diffusionEffect: setDiffusionEffect, textureEffect: setTextureEffect,
    characterParams: setCharacterParams, movementParams: setMovementParams,
    diffusionParams: setDiffusionParams, textureParams: setTextureParams,
    isDroneEnabled: setIsDroneEnabled, droneMasterVolume: setDroneMasterVolume,
    droneFilterCutoff: setDroneFilterCutoff, droneFilterResonance: setDroneFilterResonance,
    droneSpread: setDroneSpread, droneLfoFreq: setDroneLfoFreq, droneLfoAmount: setDroneLfoAmount,
    droneLfoTarget: setDroneLfoTarget, droneSaturation: setDroneSaturation,
    droneReverbSend: setDroneReverbSend, droneSubAmount: setDroneSubAmount, droneVoices: setDroneVoices,
    droneRack: setDroneRack, seqRack: setSeqRack,
    isDroneEvolving: setIsDroneEvolving, droneEvolutionAmount: setDroneEvolutionAmount,
    droneCharacterEffect: setDroneCharacterEffect, droneMovementEffect: setDroneMovementEffect,
    droneDiffusionEffect: setDroneDiffusionEffect, droneTextureEffect: setDroneTextureEffect,
    droneCharacterParams: setDroneCharacterParams, droneMovementParams: setDroneMovementParams,
    droneDiffusionParams: setDroneDiffusionParams, droneTextureParams: setDroneTextureParams,
    isDroneSequencerEnabled: setIsDroneSequencerEnabled, droneSequencerBpm: setDroneSequencerBpm,
    droneSequencerSwing: setDroneSequencerSwing,
    droneSequencerLinkToMatrix: setDroneSequencerLinkToMatrix,
    droneSequencerSyncToGlobal: setDroneSequencerSyncToGlobal,
    droneSequencerVoices: setDroneSequencerVoices,
    droneSequencerMasterVolumes: setDroneSequencerMasterVolumes,
    droneSequencerOverallVolume: setDroneSequencerOverallVolume,
    isSequencerGenerative: setIsSequencerGenerative, sequencerMutationRate: setSequencerMutationRate,
    seqCharacterEffect: setSeqCharacterEffect, seqMovementEffect: setSeqMovementEffect,
    seqDiffusionEffect: setSeqDiffusionEffect, seqTextureEffect: setSeqTextureEffect,
    seqCharacterParams: setSeqCharacterParams, seqMovementParams: setSeqMovementParams,
    seqDiffusionParams: setSeqDiffusionParams, seqTextureParams: setSeqTextureParams,
    masterReverbSend: setMasterReverbSend, masterCompression: setMasterCompression,
    masterSaturation: setMasterSaturation, masterFilterCutoff: setMasterFilterCutoff,
    visualColorMode: setVisualColorMode, visualPalette: setVisualPalette,
    visualPaletteName: setVisualPaletteName,
    visualBackgroundFilter: setVisualBackgroundFilter,
    isVisualsEvolving: setIsVisualsEvolving, visualsEvolutionAmount: setVisualsEvolutionAmount,
    isEvolutionLinked: setIsEvolutionLinked,
    scanPreset: name => setActivePreset(byName(SCAN_PRESETS, name) ?? 0),
    patchName: name => setActivePatch(byName(PATCHES, name)),
    dronePatch: name => setActiveDronePatch(byName(DRONE_PATCHES, name)),
    dronePreset: name => setActiveDronePreset(byName(DRONES, name)),
    sequencerPreset: name => setActiveSequencerPreset(byName(SEQUENCES, name)),
  });
  // What every control starts on, for a patch that leaves some out.
  const [defaultPatch] = useState(() => structuredClone(patchNow));
  /** A patch from the player's list or a file (1.28), over the defaults, playing or not. */
  const openPatch = ({ patch, picture }: Pick<OpenedPatch, 'patch' | 'picture'>) => {
    // As in applyPatch: build every effect afresh, and let no colour or pitch carry over.
    [characterNodesRef, movementNodesRef, diffusionNodesRef, textureNodesRef,
      droneCharacterNodesRef, droneMovementNodesRef, droneDiffusionNodesRef, droneTextureNodesRef,
      seqCharacterNodesRef, seqMovementNodesRef, seqDiffusionNodesRef, seqTextureNodesRef].forEach(r => {
      if (r.current) r.current.currentEffect = '';
    });
    hueStateRef.current.fill(null);
    pitchOffsetRef.current.fill(null);
    loadPatch({ ...structuredClone(defaultPatch), ...patch });
    setScanTime(0);
    scanTimeRef.current = 0;
    if (!picture) return;
    if (isWebcamActive) void toggleWebcam();
    setImage(picture);
    setVideoUrl(null);
    setMediaType('image');
    setIsLoaded(true);
  };
  const loadSettings = (saved: Partial<Settings>) => applyFields<Settings>(saved, {
    volume: setVolume, limiterCeiling: setLimiterCeiling, isVisualsEnabled: setIsVisualsEnabled,
    recordingMode: setRecordingMode, audioFormat: setAudioFormat, videoFormat: setVideoFormat,
    recordingQuality: setRecordingQuality, recordingResolution: setRecordingResolution,
    recordingCapture: setRecordingCapture,
  });
  // Read once, before anything is written. A first visit keeps nothing until it has played.
  const [remembered] = useState(() => ({
    patch: readSaved(PATCH, readStored(PATCH_KEY)), settings: readSaved(SETTINGS, readStored(SETTINGS_KEY)),
  }));
  useAutosave(PATCH_KEY, patchNow, !firstRun.isFirstRun);
  useAutosave(SETTINGS_KEY, settingsNow, !firstRun.isFirstRun);

  // A visit opens on the patch the last one left (1.27), with a new picture. With nothing
  // saved it opens on a random patch and presets, and a first visit on the demo picture and
  // its patch (PLAN 24).
  useEffect(() => {
    if (!firstRun.isFirstRun && remembered.settings) loadSettings(remembered.settings);
    if (!image && firstRun.isFirstRun) {
      applyPatch(PATCHES.indexOf(FIRST_LIGHT));
      setVisualPalette(FIRST_LIGHT_PALETTE);
      // Off, but loaded with sounds in the patch's key, so the Drone and Seq buttons have
      // something to play when they are switched on.
      applyDronePatch(DRONE_PATCHES.findIndex(p => p.name === FIRST_LIGHT_COMPANIONS.drone));
      applySequencerPreset(SEQUENCER_PRESETS.findIndex(p => p.name === FIRST_LIGHT_COMPANIONS.sequencer));
      setIsDroneEnabled(false);
      setIsDroneSequencerEnabled(false);
      setImage(firstRun.openDemo());
      setMediaType('image');
      setIsLoaded(true);
      setIsSynthMatrixEnabled(true);
    } else if (!image && remembered.patch) {
      loadPatch(remembered.patch);
      // First Light is made for the demo picture.
      setImage(remembered.patch.patchName === FIRST_LIGHT.name ? firstRun.openDemo() : generateProceduralArt(512));
      setMediaType('image');
      setIsLoaded(true);
    } else if (!image) {
      // Random optical synth patch
      const randomPatchIdx = Math.floor(Math.random() * PATCHES.length);
      applyPatch(randomPatchIdx);

      // Random drone patch
      const randomDronePatchIdx = Math.floor(Math.random() * DRONE_PATCHES.length);
      applyDronePatch(randomDronePatchIdx);

      // Random sequencer preset
      const randomSeqPresetIdx = Math.floor(Math.random() * SEQUENCES.length);
      applySequencerPreset(randomSeqPresetIdx);

      // Enable drone and sequencer
      setIsDroneEnabled(true);
      setIsDroneSequencerEnabled(true);

      // Random visual palette
      const randomPaletteIdx = Math.floor(Math.random() * VISUAL_PALETTES.length);
      setVisualPalette(VISUAL_PALETTES[randomPaletteIdx].colors);
      setVisualPaletteName(VISUAL_PALETTES[randomPaletteIdx].name);

      // Reset scan center
      setScanCenterX(0.5);
      setScanCenterY(0.5);

      // Generate procedural art
      setImage(generateProceduralArt(512));
      setMediaType('image');
      setIsLoaded(true);
      setIsSynthMatrixEnabled(true);
    }
  }, [generateProceduralArt]);

  const handleFeelingLucky = useCallback(async () => {
    if (isGeneratingArt) return;
    trackFeelingLucky();
    setIsGeneratingArt(true);

    // Start audio first (must be triggered directly from user gesture)
    await initAudio();

    // Yield to browser so spinner renders before heavy canvas work
    await new Promise(resolve => setTimeout(resolve, 30));

    try {
      // Pick a random patch
      const randomPatchIdx = Math.floor(Math.random() * PATCHES.length);
      applyPatch(randomPatchIdx);
      setScanTime(0);
      scanTimeRef.current = 0;

      // Reset scan center
      setScanCenterX(0.5);
      setScanCenterY(0.5);

      // Disable drone and sequencer — "I'm Feeling Lucky" should only enable the optical scanner
      setIsDroneEnabled(false);
      setIsDroneSequencerEnabled(false);

      // Randomize visual palette
      const randomPaletteIdx = Math.floor(Math.random() * VISUAL_PALETTES.length);
      setVisualPalette(VISUAL_PALETTES[randomPaletteIdx].colors);
      setVisualPaletteName(VISUAL_PALETTES[randomPaletteIdx].name);

      // Generate procedural art
      const imageUrl = generateProceduralArt(512);
      if (!imageUrl || imageUrl === 'data:,') throw new Error('canvas empty');
      setImage(imageUrl);
      setVideoUrl(null);
      setMediaType('image');
      setIsLoaded(true);
      trackMediaLoaded('procedural', 'generated');
      setIsPlaying(true);
      setIsSynthMatrixEnabled(true);
    } catch (e) {
      // Fallback: solid gradient image via SVG data URL
      const hue = Math.floor(Math.random() * 360);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="hsl(${hue},80%,30%)"/><stop offset="100%" stop-color="hsl(${(hue+120)%360},80%,60%)"/></linearGradient></defs><rect width="512" height="512" fill="url(#g)"/></svg>`;
      setImage('data:image/svg+xml;base64,' + btoa(svg));
      setMediaType('image');
      setIsLoaded(true);
    } finally {
      setIsGeneratingArt(false);
    }
  }, [generateProceduralArt, applyPatch, applyDronePatch, applySequencerPreset, initAudio, isGeneratingArt]);

  const playStep = useCallback((vIdx: number, sIdx: number) => {
    if (!audioContextRef.current || !droneSequencerVoicesRef.current[vIdx]) return;
    const audioNow = audioContextRef.current.currentTime;
    const voice = droneSequencerVoicesRef.current[vIdx];
    const vSettings = droneSequencerVoices[vIdx];
    
    let midiNote = vSettings.pitch[sIdx];
    
    // Quantization Link
    if (droneSequencerLinkToMatrix) {
      const freq = 440 * Math.pow(2, (midiNote - 69) / 12);
      const quantizedFreq = quantizeFrequency(freq, adjustedScale);
      midiNote = 69 + 12 * Math.log2(quantizedFreq / 440);
    }

    const freq = 440 * Math.pow(2, (midiNote - 69) / 12);
    const stepVol = vSettings.volume[sIdx] * droneSequencerMasterVolumesRef.current[vIdx];
    const adsr = vSettings.adsr;
    const duration = vSettings.duration[sIdx] ?? 0.5;
    const baseStepDuration = 60 / (effectiveBpm * 4); // 16th notes
    const noteDuration = baseStepDuration * duration;
    
    voice.osc.type = vSettings.type === 'auto' ? (vIdx === 3 ? 'square' : 'sine') : oscillatorWave(vSettings.type);
    voice.osc.frequency.setValueAtTime(freq, audioNow);
    
    // Trigger ADSR (src/lib/stepEnvelope.ts, PLAN item 3)
    scheduleStepEnvelope(voice.gain.gain, audioNow, stepVol, noteDuration, adsr);
    seqRackRef.current?.step(vIdx, audioNow, freq, vSettings.volume[sIdx], noteDuration);
  }, [droneSequencerVoices, droneSequencerMasterVolumes, droneSequencerLinkToMatrix, scaleName, rootNoteIndex, adjustedScale, effectiveBpm]);

  // The scan path: a formula that fails leaves the last good one playing (PLAN item 2).
  const scanXRef = useRef(new ScanFormula((_t, i, n, w) => (i / n) * w));
  const scanYRef = useRef(new ScanFormula((_t, i, n, _w, h) => (i / n) * h));
  const [formulaXError, setFormulaXError] = useState<string | null>(null);
  const [formulaYError, setFormulaYError] = useState<string | null>(null);
  useEffect(() => setFormulaXError(scanXRef.current.set(formulaX)), [formulaX]);
  useEffect(() => setFormulaYError(scanYRef.current.set(formulaY)), [formulaY]);

  // Ref-based prop syncing for the audio loop — avoids 35-dependency useCallback
  const synthParamsRef = useRef({
    isPlaying, isSynthMatrixEnabled, isMuted, scanSpeed, baseFreq, freqRange,
    freqMod, ampMod, cutoffMod, qMod, voiceMappings, voiceWaveShapes,
    scanCenterX, scanCenterY, scanScale, scanPointSize, triggerThreshold, adsr,
    isWebcamActive, mediaType, isSequencerEnabled, bpm, adjustedScale,
    quantizeAmount, mutationAmount, isEvolving, mouseInfluence, voiceCount, voicesOn, playOnChange, changeAmount,
    isScanSpeedSynced, isPerformanceMode, visualColorMode,
    pitchMode, hueWheel, colourMode, isScaleLocked, glide, pitchModSemis, rootNoteIndex,
    loudnessContour, autoLevel, droneSequencerSyncToGlobal
  });
  synthParamsRef.current = {
    isPlaying, isSynthMatrixEnabled, isMuted, scanSpeed, baseFreq, freqRange,
    freqMod, ampMod, cutoffMod, qMod, voiceMappings, voiceWaveShapes,
    scanCenterX, scanCenterY, scanScale, scanPointSize, triggerThreshold, adsr,
    isWebcamActive, mediaType, isSequencerEnabled, bpm, adjustedScale,
    quantizeAmount, mutationAmount, isEvolving, mouseInfluence, voiceCount, voicesOn, playOnChange, changeAmount,
    isScanSpeedSynced, isPerformanceMode, visualColorMode,
    pitchMode, hueWheel, colourMode, isScaleLocked, glide, pitchModSemis, rootNoteIndex,
    loudnessContour, autoLevel, droneSequencerSyncToGlobal
  };

  // MIDI (src/midi, PLAN 14b): knobs move these controls, a keyboard picks the key, and the
  // scan below sends its voices out as notes. Mute is left out: the notes go on without it.
  const midi = useMidi({
    controls: {
      scanSpeed: [scanSpeed, setScanSpeed], scanCenterX: [scanCenterX, setScanCenterX], scanCenterY: [scanCenterY, setScanCenterY],
      scanScale: [scanScale, setScanScale], triggerThreshold: [triggerThreshold, setTriggerThreshold], bpm: [bpm, setBpm],
      volume: [volume, setVolume], synthVolume: [synthMatrixVolume, setSynthMatrixVolume],
      droneVolume: [droneMasterVolume, setDroneMasterVolume], seqVolume: [droneSequencerOverallVolume, setDroneSequencerOverallVolume],
      reverb: [masterReverbSend, setMasterReverbSend], compression: [masterCompression, setMasterCompression],
      saturation: [masterSaturation, setMasterSaturation], filter: [masterFilterCutoff, setMasterFilterCutoff],
    },
    steps: isScanSpeedSynced ? { scanSpeed: 0.25 } : {},
    slots: [
      { slot: 'character', defs: EFFECT_PARAMS[characterEffect], params: characterParams, set: setCharacterParams },
      { slot: 'movement', defs: EFFECT_PARAMS[movementEffect], params: movementParams, set: setMovementParams },
      { slot: 'diffusion', defs: EFFECT_PARAMS[diffusionEffect], params: diffusionParams, set: setDiffusionParams },
      { slot: 'texture', defs: EFFECT_PARAMS[textureEffect], params: textureParams, set: setTextureParams },
    ],
    onKey: ({ root, scale, freq }) => {
      setRootNoteIndex(root);
      if (scale) setScaleName(scale);
      setBaseFreq(freq);
      setIsScaleLocked(true);
    },
    playing: isPlaying && isSynthMatrixEnabled,
    perf: isPerformanceMode,
  });

  // Sound Synthesis Loop — mount-only effect, reads all params from refs
  useEffect(() => {
    let alive = true;

    // Sample the picture and set the voices: every animation frame, or with the Step
    // Sequencer on once per `step`, at the step's time. False: not ready, call again.
    const scan = (step?: ScannerStep): boolean => {

    const {
      isPlaying, isSynthMatrixEnabled, isMuted, scanSpeed, baseFreq, freqRange,
      freqMod, ampMod, cutoffMod, qMod, voiceMappings, voiceWaveShapes,
      scanCenterX, scanCenterY, scanScale, scanPointSize, triggerThreshold, adsr,
      isWebcamActive, mediaType, isSequencerEnabled, bpm, adjustedScale,
      quantizeAmount, mutationAmount, isEvolving, mouseInfluence, voiceCount, voicesOn, playOnChange, changeAmount,
      isScanSpeedSynced, isPerformanceMode, visualColorMode,
      pitchMode, hueWheel, colourMode, isScaleLocked, glide, pitchModSemis, rootNoteIndex,
      loudnessContour, autoLevel
    } = synthParamsRef.current;

    if (!isPlaying || !isSynthMatrixEnabled || !samplingCanvasRef.current || !audioContextRef.current || oscillatorsRef.current.length === 0) {
      return true;
    }

    // Performance mode: throttle to ~30fps by skipping every other frame
    if (!step && isPerformanceMode && perfFrameCountRef.current++ % 2 !== 0) {
      return true;
    }

    const canvas = samplingCanvasRef.current;

    // Cache the 2D context — getContext is non-trivial; no need to call every frame
    if (!samplingCtxRef.current) {
      samplingCtxRef.current = canvas.getContext('2d', { willReadFrequently: true });
    }
    const ctx = samplingCtxRef.current;
    if (!ctx) {
      return true;
    }

    // Optimization: Limit sampling resolution for performance
    const sampleW = isPerformanceMode ? 160 : 320;
    const sampleH = isPerformanceMode ? 90 : 180;

    // If video or webcam, draw current frame to canvas every frame (content changes)
    if (isWebcamActive && webcamVideoRef.current) {
      const video = webcamVideoRef.current;
      if (video.readyState >= 2) {
        if (canvas.width !== sampleW || canvas.height !== sampleH) {
          canvas.width = sampleW;
          canvas.height = sampleH;
          samplingCtxRef.current = null;
          return false;
        }
        drawShownPart(ctx, video);
      }
    } else if (mediaType === 'video' && videoRef.current) {
      const video = videoRef.current;
      if (video.videoWidth > 0) {
        if (canvas.width !== sampleW || canvas.height !== sampleH) {
          canvas.width = sampleW;
          canvas.height = sampleH;
          samplingCtxRef.current = null;
          return false;
        }
        drawShownPart(ctx, video);
      }
    } else if (mediaType === 'image' && imageRef.current) {
      // For static images, only redraw when the image, its size on screen or the resolution changes; cache pixel data
      const img = imageRef.current;
      if (img.naturalWidth > 0) {
        const cacheKey = `${imageLoadsRef.current}|${sampleW}x${sampleH}|${img.clientWidth}x${img.clientHeight}`;
        if (cacheKey !== cachedImageKeyRef.current || !cachedImageDataRef.current) {
          if (canvas.width !== sampleW || canvas.height !== sampleH) {
            canvas.width = sampleW;
            canvas.height = sampleH;
            samplingCtxRef.current = null;
            return false;
          }
          drawShownPart(ctx, img);
          cachedImageDataRef.current = ctx.getImageData(0, 0, sampleW, sampleH).data.slice();
          cachedImageKeyRef.current = cacheKey;
        }
      }
    }

    const currentW = canvas.width;
    const currentH = canvas.height;
    const n = SAMPLE_POINTS;

    // Increment scan time
    const now = performance.now();
    const deltaTime = (now - lastFrameTimeRef.current) / 1000;
    lastFrameTimeRef.current = now;

    let effectiveScanSpeed = scanSpeed;
    if (isScanSpeedSynced) {
      // Sync scan speed to BPM: 1.0 = 1 loop per 4 beats (standard bar)
      // We'll make scanSpeed a multiplier of this base sync
      effectiveScanSpeed = (bpm / 60) * 0.25 * scanSpeed;
    } else {
      // Maintain old behavior approximately (0.01 per frame at 60fps = 0.6 per second)
      effectiveScanSpeed = scanSpeed * 0.6;
    }

    scanTimeRef.current += ((step ? step.seconds : deltaTime) * effectiveScanSpeed);
    const t = scanTimeRef.current;

    // What can't be scheduled on the audio clock waits for the step to be heard.
    const whenHeard = (run: () => void) => { if (step) scannerClock.at(step.time, run); else run(); };
    whenHeard(() => { if (phaseRef.current) phaseRef.current.textContent = String(Math.floor(t)); });

    const newPoints: ScanPoint[] = [];

    // Use cached pixel data for static images; otherwise read from canvas
    const imageData = (mediaType === 'image' && cachedImageDataRef.current)
      ? cachedImageDataRef.current
      : ctx.getImageData(0, 0, currentW, currentH).data;

    // Precompute raw scan positions once — reused by both palette extraction and voice loop
    const rawX = scanXRef.current.positions(t, n, currentW, currentH, setFormulaXError);
    const rawY = scanYRef.current.positions(t, n, currentW, currentH, setFormulaYError);

    // Extract colors for auto palette — only do work on update frames
    if (visualColorMode === 'auto' && isPlaying && !isBouncing() && (step || autoPaletteFrameCountRef.current++ % 6 === 0)) {
      const newAutoPalette: string[] = [];
      for (let i = 0; i < voiceCount; i++) {
        const x = Math.floor(Math.max(0, Math.min(currentW - 1, rawX[pathPlace(i, voiceCount)])));
        const y = Math.floor(Math.max(0, Math.min(currentH - 1, rawY[pathPlace(i, voiceCount)])));
        const idx = (y * currentW + x) * 4;
        const compR = 255 - imageData[idx];
        const compG = 255 - imageData[idx + 1];
        const compB = 255 - imageData[idx + 2];
        newAutoPalette.push(`rgb(${compR}, ${compG}, ${compB})`);
      }
      setAutoPalette(newAutoPalette);
    }

    // Precompute constants outside the voice loop
    const mousePos = HAS_HOVER ? mousePosRef.current : null;
    const mouseRadius = currentW * 0.3;
    const mouseRadiusSq = mouseRadius * mouseRadius;
    const vizW = isPerformanceMode ? 320 : 640;
    const vizH = isPerformanceMode ? 180 : 360;
    const vizScaleX = vizW / currentW;
    const vizScaleY = vizH / currentH;

    // Evaluate formulas and sample
    const clockNow = audioContextRef.current.currentTime;
    const envAt = Math.max(step ? step.time : 0, clockNow + ENVELOPE_LEAD);
    const audioNow = step ? envAt : clockNow;
    // Evolution drifts by the frame; a step makes up the 60ths of a second it covers.
    const evolveKeep = step ? Math.pow(0.95, step.seconds * 60) : 0.95;
    const rackVoices = rackRef.current?.playing ? rackRef.current : null;
    const voiceStep = isPerformanceMode && !rackVoices && voiceCount === 16 ? 2 : 1; // Skip alternate voices in perf mode
    const changes = changeGateRef.current;
    if (!playOnChange) changes.forget();
    if (scannedCountRef.current !== voiceCount) { // other registers, other places on the path
      scannedCountRef.current = voiceCount;
      pitchOffsetRef.current.fill(null);
      hueStateRef.current.fill(null);
      changes.forget();
    }
    let weightSum = 0, weightCount = 0;
    const setLevels: ((norm: number) => void)[] = []; // once every voice's weight is known
    for (let i = 0; i < SAMPLE_POINTS; i++) {
      try {
        const { osc, gain, envelope, filter, panner } = oscillatorsRef.current[i];

        const skipped = i % voiceStep !== 0;
        if (skipped && !voiceStatesRef.current[i]) continue;
        const rackVoice = rackVoiceOf(i, voiceCount);

        let x = rawX[pathPlace(Math.min(i, voiceCount - 1), voiceCount)];
        let y = rawY[pathPlace(Math.min(i, voiceCount - 1), voiceCount)];

        // Apply Mutation Offsets
        if (isEvolving) {
          x += mutationOffsetsRef.current[i].x * currentW * mutationAmount;
          y += mutationOffsetsRef.current[i].y * currentH * mutationAmount;
        }

        // Apply Scanner Transform (Center and Scale)
        x = (x - currentW/2) * scanScale + currentW * scanCenterX;
        y = (y - currentH/2) * scanScale + currentH * scanCenterY;

        // Apply Mouse Influence — use squared-distance check to avoid sqrt when out of range
        if (mousePos) {
          const dx = mousePos.x * currentW - x;
          const dy = mousePos.y * currentH - y;
          const distSq = dx * dx + dy * dy;
          if (distSq < mouseRadiusSq) {
            const force = (1 - Math.sqrt(distSq) / mouseRadius) * mouseInfluence;
            x += dx * force;
            y += dy * force;
          }
        }

        // Clamp to canvas bounds
        x = Math.max(0, Math.min(currentW - 1, x));
        y = Math.max(0, Math.min(currentH - 1, y));

        // Map to visual canvas coordinates (matching ScanningVisuals dimensions)
        if (i < voiceCount && !skipped) newPoints.push({ x: x * vizScaleX, y: y * vizScaleY });

        if (!voicesOn[i] || skipped) {
          changes.forget(i);
          envelope.fade(envAt, 0.05);
          rackVoices?.off(rackVoice, audioNow);
          voiceStatesRef.current[i] = false;
          midi.voice(audioContextRef.current, audioNow, i, false);
          continue;
        }

        // Spatial averaging: sample area around scan point based on scanPointSize
        const sampleX = Math.floor(x);
        const sampleY = Math.floor(y);

        if (sampleX >= 0 && sampleX < currentW && sampleY >= 0 && sampleY < currentH) {
          let r: number, g: number, b: number;
          if (scanPointSize <= 1) {
            // Single pixel sampling (original behavior)
            const index = (sampleY * currentW + sampleX) * 4;
            r = imageData[index];
            g = imageData[index + 1];
            b = imageData[index + 2];
          } else {
            // Spatial averaging with stride — cap samples to ~25 max for performance
            const radius = Math.floor(scanPointSize / 2);
            const x0 = Math.max(0, sampleX - radius);
            const x1 = Math.min(currentW - 1, sampleX + radius);
            const y0 = Math.max(0, sampleY - radius);
            const y1 = Math.min(currentH - 1, sampleY + radius);
            const span = Math.max(x1 - x0, y1 - y0, 1);
            const stride = span > 5 ? Math.ceil(span / 5) : 1;
            let totalR = 0, totalG = 0, totalB = 0, count = 0;
            for (let py = y0; py <= y1; py += stride) {
              const rowBase = py * currentW;
              for (let px = x0; px <= x1; px += stride) {
                const idx = (rowBase + px) * 4;
                totalR += imageData[idx];
                totalG += imageData[idx + 1];
                totalB += imageData[idx + 2];
                count++;
              }
            }
            r = totalR / count;
            g = totalG / count;
            b = totalB / count;
          }

          const hsl = rgbToHsl(r, g, b);
          const colour = readColour(r, g, b, colourMode, hueStateRef.current[i]);
          if (colour.hasHue) hueStateRef.current[i] = colour.hue;
          const traits: Record<ImageTrait, number> = {
            brightness: colour.brightness,
            hue: colour.hue,
            saturation: colour.saturation,
            lightness: colour.lightness,
            x: x / currentW,
            y: y / currentH,
            height: 1 - y / currentH
          };

          const voiceMapping = voiceMappings[i];
          const voiceAdsr = adsr[i];

          // Apply Mappings
          const freqTrait = traits[voiceMapping.frequency];
          const pitch = pitchOf(voiceCount, {
            mode: pitchMode, i, baseFreq, freqRange, freqMod, pitchModSemis,
            trait: freqTrait, traitIsHue: voiceMapping.frequency === 'hue', hasHue: colour.hasHue,
            rootPc: rootNoteIndex, prevOffset: pitchOffsetRef.current[i],
            huePc: hueWheel === 'even' ? undefined : wheelPitchClass(hueWheel, namedHue(colour.hue, colourMode)),
          });
          pitchOffsetRef.current[i] = pitch.offset;
          let freq = pitch.freq;

          if (isScaleLocked || isSequencerEnabled) {
            const quantizedFreq = quantizeFrequency(freq, adjustedScale);
            freq = freq + (quantizedFreq - freq) * quantizeAmount;
          }

          const ampTrait = traits[voiceMapping.amplitude];
          // Equal-loudness weight (S4), over the power mean of all the voices' (set below).
          const rawWeight = loudnessWeight(freq, loudnessContour);
          weightSum += rawWeight * rawWeight; weightCount++;
          // Hysteresis: require higher brightness to trigger ON, lower to trigger OFF
          // This prevents rapid chattering at light/dark boundaries
          const onThreshold = triggerThreshold;
          const offThreshold = Math.max(0.02, triggerThreshold * 0.6);
          const isBright = voiceStatesRef.current[i]
            ? ampTrait > offThreshold   // already on: stay on until well below threshold
            : ampTrait > onThreshold;   // currently off: need to exceed threshold to turn on

          // Standard scanning synthesis for all voices
          // The gate shapes the note (scannerEnvelope.ts); the picture sets its level. The
          // bus carries the overall level (voiceCountGain); each voice carries its trait and
          // its equal-loudness weight (S4). A closed gate rings out at its last level.
          const times = envelopeTimes(voiceAdsr, {
            attack: traits[voiceMapping.attack], decay: traits[voiceMapping.decay],
            sustain: traits[voiceMapping.sustain], release: traits[voiceMapping.release],
          });
          // Play on change: a note starts when the colour has changed enough, is held for its
          // attack and decay, and keeps its pitch until the next one.
          const strikes = playOnChange && isBright && changes.strikes(i, envAt, r, g, b, changeAmount);
          if (strikes) changes.strike(i, envAt, r, g, b, freq, times.attack + times.decay);
          if (playOnChange) freq = changes.pitch(i) ?? freq;
          const isTriggered = isBright && (!playOnChange || changes.holds(i, envAt));
          const cents = pitchMode === 'picture' ? unisonCents(i, voiceCount) : 0;
          osc.frequency.setTargetAtTime(freq * Math.pow(2, cents / 1200), audioNow, Math.max(0.005, glide));
          if (isTriggered) {
            const opening = strikes || !voiceStatesRef.current[i];
            const level = ampTrait * rawWeight * ampMod * (isMuted ? 0 : 1), envelopeNow = envelope.levelAt(envAt);
            setLevels.push(norm => setVoiceLevel(gain.gain, envAt, level / norm, opening, envelopeNow));
            if (opening) envelope.open(envAt, times);
            else envelope.track(envAt, times.sustain);
          } else if (voiceStatesRef.current[i]) {
            envelope.close(envAt, times.release);
          }
          voiceStatesRef.current[i] = isTriggered;
          const struck = rackVoices?.voice(rackVoice, audioNow, {
            hz: freq, level: Math.min(1, ampTrait * rawWeight * ampMod * RACK_VOICE_LEVEL) * (isMuted ? 0 : 1),
            bright: Math.max(0, Math.min(1, traits[voiceMapping.cutoff] + filterOctaves(i, voiceCount) / 5)),
            pan: traits[voiceMapping.pan] * 2 - 1, open: isTriggered, strike: playOnChange ? strikes : undefined,
          });
          midi.voice(audioContextRef.current, struck?.at ?? envAt, i, isTriggered, struck?.hz ?? freq, ampTrait, rackVoices ? !!struck?.strike : playOnChange ? strikes : undefined);
          if (isTriggered) newPoints[newPoints.length - 1].freq = freq; // its name on the picture

          const cutoffTrait = traits[voiceMapping.cutoff];
          // Raise minimum cutoff to 800Hz so fundamentals aren't buried
          filter.frequency.setTargetAtTime((800 + cutoffTrait * cutoffMod) * Math.pow(2, filterOctaves(i, voiceCount)), audioNow, 0.05);

          const qTrait = traits[voiceMapping.q];
          // Cap Q at 12 to prevent extreme resonance that creates noise
          filter.Q.setTargetAtTime(Math.min(12, qTrait * qMod), audioNow, 0.05);

          // filter.type is 'lowpass' by default and never changes — no need to set it each frame

          const panTrait = traits[voiceMapping.pan];
          const targetPan = (panTrait * 2) - 1; // Map 0..1 to -1..1
          panner.pan.setTargetAtTime(targetPan, audioNow, 0.05);

          // Update Mutation Offsets based on current traits
          if (isEvolving && isTriggered) {
            mutationOffsetsRef.current[i] = {
              x: (mutationOffsetsRef.current[i].x * evolveKeep) + (traits.hue - 0.5) * 2 * (1 - evolveKeep),
              y: (mutationOffsetsRef.current[i].y * evolveKeep) + (traits.brightness - 0.5) * 2 * (1 - evolveKeep)
            };
          }

          // Only update oscillator wave type when it has actually changed
          whenHeard(() => {
          const chosen = voiceWaveShapes[i];
          const wave = chosen !== 'auto' ? chosen
            : voiceCount !== 16 ? toneName(i)
            : hsl.h >= 0.33 && hsl.h < 0.66 ? 'triangle' : 'sine';
          if (voiceWaveStateRef.current[i] !== wave) {
            const table = periodicWavesRef.current[wave];
            if (table) osc.setPeriodicWave(table); else osc.type = wave as OscillatorType;
            voiceWaveStateRef.current[i] = wave;
          }
          });
        }
      } catch (e) {
        errorOnce("Scanning error at point", i, e);
      }
    }
    whenHeard(() => { scanPointsRef.current = newPoints; });

    rackVoices?.flush();

    if (weightCount) {
      const norm = Math.sqrt(weightSum / weightCount);
      setLevels.forEach(set => set(norm));
    }

    // Scanner level (S4): divide by the root of the voices sounding. Falling fast when
    // voices join keeps the sum from overshooting; rising slowly lets releases ring out.
    if (scannerLevelGainRef.current) {
      let sounding = 0;
      for (let i = 0; i < SAMPLE_POINTS; i += voiceStep) if (voiceStatesRef.current[i]) sounding++;
      const level = voiceCountGain(sounding * voiceStep, autoLevel) * (autoLevel ? 1 : fixedLevelLift(voiceCount));
      if (level !== scannerLevelRef.current) {
        scannerLevelGainRef.current.gain.setTargetAtTime(level, audioNow, level < scannerLevelRef.current ? 0.015 : 0.25);
        scannerLevelRef.current = level;
      }
    }

    return true;
    };
    // A scan that throws is reported and skipped, on a frame or a step (PLAN item 2).
    let lastFault = '';
    const tryScan = (step?: ScannerStep): boolean => {
      try {
        return scan(step);
      } catch (e) {
        if (String(e) !== lastFault) console.error('Scan failed:', e);
        lastFault = String(e);
        return true;
      }
    };
    scanRef.current = tryScan;

    // One frame of the scanner. A bounce gives its own step: the time and length of its frame.
    const frame = (step?: ScannerStep) => {
      const now = audioContextRef.current?.currentTime ?? 0;
      scannerClock.flush(now);
      // The Step Sequencer's steps come from its own timer, below; after it is switched
      // off, its last step plays before the frames take the voices back.
      if (!synthParamsRef.current.isSequencerEnabled && !scannerClock.pending(now + ENVELOPE_LEAD) && !tryScan(step) && step) tryScan(step);
    };
    frameRef.current = frame;

    const updateSound = () => {
      if (!alive) return;
      // Asked for first, so nothing below can end the loop.
      requestRef.current = requestAnimationFrame(updateSound);
      if (!isBouncing()) frame();
    };

    // Start the loop
    requestRef.current = requestAnimationFrame(updateSound);
    // With a DAW in front of the page there are no frames, and the notes go on.
    const stopHidden = whileHidden(() => midi.sending, () => {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
      updateSound();
    });
    return () => {
      alive = false;
      stopHidden();
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Mount-only: all params read from synthParamsRef

  // The Step Sequencer's clock (src/audio/scannerClock.ts, PLAN item 7): a Worker timer
  // places each 16th on the audio clock, on the drone sequencer's grid when it is synced.
  useEffect(() => {
    if (!isPlaying || !isSynthMatrixEnabled || !isSequencerEnabled) return;
    const poll = () => {
      const c = audioContextRef.current;
      if (!c) return;
      const { bpm, droneSequencerSyncToGlobal } = synthParamsRef.current;
      scannerClock.flush(c.currentTime);
      scannerClock.poll(c.currentTime, c, bpm, droneSequencerSyncToGlobal ? droneSequencerSchedulerRef.current : null, (step) => {
        // A picture of a new size takes a second try, once the sampling canvas fits it.
        if (!scanRef.current(step)) scanRef.current(step);
      });
    };
    const stopTicker = startTicker(poll);
    return () => { stopTicker(); scannerClock.stop(); };
  }, [isPlaying, isSynthMatrixEnabled, isSequencerEnabled, scannerClock]);

  // Play/pause side effects (video play/pause, oscillator fade-out)
  useEffect(() => {
    if (isPlaying) {
      if (videoRef.current) {
        videoRef.current.play().catch(e => console.error("Video play error:", e));
      }
    } else {
      if (videoRef.current) {
        videoRef.current.pause();
      }
      voiceStatesRef.current.fill(false);
      scannerClock.clear();
      // Fade out all oscillators
      if (audioContextRef.current) {
        const now = audioContextRef.current.currentTime;
        oscillatorsRef.current.forEach(({ envelope }) => envelope.fade(now + ENVELOPE_LEAD, 0.1));
      }
    }
  }, [isPlaying]);

  // Keep volumeRef in sync so initAudio can read it without a stale closure
  useEffect(() => { volumeRef.current = volume; }, [volume]);

  // Handle Master Volume
  useEffect(() => {
    if (masterGainRef.current && finalGainRef.current && synthMatrixGainRef.current && audioContextRef.current) {
      const targetVolume = (!isPlaying || isMuted) ? 0 : volume;
      const synthVolume = (!isPlaying || isMuted) ? 0 : synthMatrixVolume;
      const finalTarget = (!isPlaying || isMuted) ? 0 : 1;
      
      masterGainRef.current.gain.setTargetAtTime(targetVolume, audioContextRef.current.currentTime, 0.05);
      synthMatrixGainRef.current.gain.setTargetAtTime(synthVolume, audioContextRef.current.currentTime, 0.05);
      finalGainRef.current.gain.setTargetAtTime(finalTarget, audioContextRef.current.currentTime, 0.05);
    }
  }, [volume, synthMatrixVolume, isMuted, isPlaying]);

  // The patch's trim, after its effects
  useEffect(() => {
    const ctx = audioContextRef.current;
    if (ctx) textureNodesRef.current?.output.gain.setTargetAtTime(patchTrim, ctx.currentTime, 0.05);
  }, [patchTrim, isPlaying]);

  // Update Master Bus Effects
  useEffect(() => {
    if (!audioContextRef.current) return;
    const now = audioContextRef.current.currentTime;

    // Master Reverb — wet/dry crossfade
    if (masterBusReverbWetRef.current && masterBusReverbDryRef.current) {
      masterBusReverbWetRef.current.gain.setTargetAtTime(masterReverbSend * 0.7, now, 0.05);
      masterBusReverbDryRef.current.gain.setTargetAtTime(1 - masterReverbSend * 0.3, now, 0.05);
    }

    // Master Compression — from transparent (0) to heavy glue (1)
    if (masterBusCompRef.current) {
      masterBusCompRef.current.threshold.value = masterCompression > 0 ? -6 - masterCompression * 24 : 0; // -6 to -30
      masterBusCompRef.current.ratio.value = 1 + masterCompression * 5; // 1:1 to 6:1
      masterBusCompRef.current.knee.value = 30 - masterCompression * 20; // soft to hard
    }

    // Master Saturation — from clean (0) to warm tape (1)
    if (masterBusSatRef.current && masterBusSatGainRef.current) {
      masterBusSatRef.current.curve = makeDistortionCurve(1 + masterSaturation * 6); // tanh(1-7)
      // Compensate for volume boost from saturation
      masterBusSatGainRef.current.gain.setTargetAtTime(1 / (1 + masterSaturation * 0.5), now, 0.05);
    }

    // Master Filter — LP sweep from 200Hz to 20kHz
    if (masterBusFilterRef.current) {
      // Exponential mapping: 0 = 200Hz, 1 = 20000Hz
      const freq = 200 * Math.pow(100, masterFilterCutoff);
      masterBusFilterRef.current.frequency.setTargetAtTime(Math.min(freq, 20000), now, 0.05);
    }
  }, [masterReverbSend, masterCompression, masterSaturation, masterFilterCutoff, isPlaying]); // isPlaying: a new graph starts without them

  // Update Drone Module Parameters
  useEffect(() => {
    if (!audioContextRef.current || droneOscillatorsRef.current.length === 0) return;
    const now = audioContextRef.current.currentTime;

    // Update LFO. Its depth is in its target's units (PLAN 6): it used to be 0 to 1000 raw
    // on every target, so on Volume it swung each voice's gain by up to ±1000.
    const lfoD = lfoDepth(droneLfoTarget, droneLfoAmount);
    const trem = tremolo(DRONE_DRIVE, droneLfoTarget === 'volume' ? lfoD : 0);
    if (droneLfoRef.current && droneLfoGainRef.current) {
      droneLfoRef.current.frequency.setTargetAtTime(droneLfoFreq, now, 0.1);
      const lfoGain = droneLfoTarget === 'volume' ? trem.swing : lfoD;
      droneLfoGainRef.current.gain.setTargetAtTime(lfoGain, now, 0.1);

      // Disconnect from all possible targets first
      try {
        droneLfoGainRef.current.disconnect();
      } catch (e) {}

      // Connect to new target. Volume is a tremolo on the gain the voices share, which never
      // rises above DRONE_DRIVE or falls below zero.
      if (lfoD > 0 && droneLfoTarget === 'volume' && droneUnitGainRef.current) {
        droneLfoGainRef.current.connect(droneUnitGainRef.current.gain);
      } else if (lfoD > 0) {
        droneOscillatorsRef.current.forEach((voice) => {
          if (droneLfoTarget === 'cutoff') {
            droneLfoGainRef.current?.connect(voice.filter.frequency);
          } else if (droneLfoTarget === 'pan') {
            droneLfoGainRef.current?.connect(voice.panner.pan);
          } else if (droneLfoTarget === 'spread') {
            droneLfoGainRef.current?.connect(voice.osc.detune);
          } else if (droneLfoTarget === 'resonance') {
            droneLfoGainRef.current?.connect(voice.filter.Q);
          }
        });
      }
    }

    droneOutputRef.current?.setSaturation(droneSaturation);
    droneOutputRef.current?.setVolume(droneLevel, now);
    droneReverbRef.current?.setSend(droneReverbSend, now);

    droneRackRef.current?.set(droneVoices.map(v => v.type), droneRack);
    droneRackRef.current?.bend(droneLfoFreq, droneLfoTarget === 'spread' ? lfoD : 0);
    // The voices' settings apply through a release too, so its tail follows the sliders. A
    // voice starting from silence starts on them; one sounding glides there.
    droneOscillatorsRef.current.forEach((voice, i) => {
      const settings = droneVoices[i];
      const subVoice = droneSubOscillatorsRef.current[i];
      const fresh = voice.envelope.gate(now, isDroneEnabled, isPlaying, settings.adsr);
      const glide = (param: AudioParam, value: number) => {
        if (fresh) param.setValueAtTime(value, now); else param.setTargetAtTime(value, now, 0.1);
      };

      voice.osc.type = oscillatorWave(settings.type);
      glide(voice.osc.frequency, settings.freq);
      const cents = settings.detune + (i - 1.5) * droneSpread * 100; // spread across voices
      glide(voice.osc.detune, cents);
      droneRackRef.current?.hold(i, isDroneEnabled && isPlaying, settings.freq * 2 ** (cents / 1200), isPlaying ? settings.adsr.release : 3);
      glide(voice.gain.gain, settings.volume);
      glide(voice.panner.pan, settings.pan);
      glide(voice.filter.frequency, droneFilterCutoff);
      glide(voice.filter.Q, droneFilterResonance);
      if (subVoice) {
        glide(subVoice.osc.frequency, settings.freq / 2);
        glide(subVoice.gain.gain, settings.volume * DRONE_DRIVE * droneSubAmount);
      }
    });

    // The gain the voices share only carries the tremolo: the envelopes open and close them.
    droneUnitGainRef.current?.gain.setTargetAtTime(trem.base, now, 0.1);
  }, [isDroneEnabled, droneVoices, droneLevel, droneFilterCutoff, droneFilterResonance, isPlaying, droneSpread, droneLfoFreq, droneLfoAmount, droneLfoTarget, droneSaturation, droneReverbSend, droneSubAmount, droneRack]);

  useEffect(() => {
    seqRackRef.current?.set(droneSequencerVoices.map(v => v.type), seqRack);
  }, [droneSequencerVoices, seqRack, isPlaying]);

  // Drone Sequencer Loop
  useEffect(() => {
    if (!isPlaying || !isDroneSequencerEnabled || !audioContextRef.current || droneSequencerVoicesRef.current.length === 0) {
      if (audioContextRef.current) {
        const now = audioContextRef.current.currentTime;
        // Drop any envelope still scheduled and fade out over 50 ms.
        droneSequencerVoicesRef.current.forEach(v => fadeOutStep(v.gain.gain, now));
        seqRackRef.current?.release();
      }
      droneSequencerSchedulerRef.current?.stop();
      return;
    }

    // Steps run on the audio clock with a lookahead (src/lib/stepScheduler.ts, PLAN
    // item 7): a Worker timer schedules each step about 100 ms ahead at its grid time,
    // and the step grid's highlight follows from a queue in the animation frame.
    const stepLength = (step: number) => swungStepDuration(effectiveBpm, droneSequencerSwing, step);
    const baseStepDuration = 60 / (effectiveBpm * 4); // 16th notes
    const uiQueue: { step: number; time: number }[] = [];

    const playSeqStep = (nextStep: number, audioNow: number) => {
        droneSequencerLastStepRef.current = nextStep;
        uiQueue.push({ step: nextStep, time: audioNow });

        // Generative Evolution
        if (isSequencerGenerative) {
          setDroneSequencerVoices(prev => {
            let newVoices: typeof prev | null = null;
            
            prev.forEach((voice, i) => {
              if (Math.random() < sequencerMutationRate) {
                if (!newVoices) {
                  newVoices = prev.map(v => ({
                    ...v,
                    steps: [...v.steps],
                    pitch: [...v.pitch],
                    duration: [...v.duration]
                  }));
                }
                
                const r = Math.random();
                if (r < 0.4) {
                  // Flip step
                  newVoices[i].steps[nextStep] = !newVoices[i].steps[nextStep];
                } else if (r < 0.7) {
                  // Shift pitch (within reasonable range)
                  const currentPitch = newVoices[i].pitch[nextStep];
                  const shift = Math.random() > 0.5 ? 2 : -2;
                  newVoices[i].pitch[nextStep] = Math.max(24, Math.min(108, currentPitch + shift));
                } else {
                  // Change duration
                  newVoices[i].duration[nextStep] = Math.random() * 0.9 + 0.1;
                }
              }
            });
            
            return newVoices || prev;
          });
        }

        droneSequencerVoicesRef.current.forEach((voice, i) => {
          const vSettings = droneSequencerVoicesRefState.current[i];
          
          // Probability Check
          const prob = vSettings.probability[nextStep] ?? 1.0;
          const shouldTrigger = vSettings.steps[nextStep] && Math.random() < prob;

          if (shouldTrigger) {
            let midiNote = vSettings.pitch[nextStep];
            
            // Quantization Link
            if (droneSequencerLinkToMatrix) {
              const freq = 440 * Math.pow(2, (midiNote - 69) / 12);
              const quantizedFreq = quantizeFrequency(freq, adjustedScale);
              midiNote = 69 + 12 * Math.log2(quantizedFreq / 440);
            }

            const freq = 440 * Math.pow(2, (midiNote - 69) / 12);
            const stepVol = vSettings.volume[nextStep] * droneSequencerMasterVolumesRef.current[i];
            const adsr = vSettings.adsr;
            const duration = vSettings.duration[nextStep] ?? 0.5;
            const noteDuration = baseStepDuration * duration;
            
            // One voice that fails to schedule must not stop the others or the loop.
            try {
              voice.osc.type = vSettings.type === 'auto' ? (i === 3 ? 'square' : 'sine') : oscillatorWave(vSettings.type);
              voice.osc.frequency.setValueAtTime(freq, audioNow);
              // Trigger ADSR (src/lib/stepEnvelope.ts, PLAN item 3)
              scheduleStepEnvelope(voice.gain.gain, audioNow, stepVol, noteDuration, adsr);
              seqRackRef.current?.step(i, audioNow, freq, vSettings.volume[nextStep], noteDuration);
            } catch (err) {
              console.warn('Sequencer voice', i, 'step', nextStep, err);
            }
          }
        });
    };

    // One scheduler for the sequencer's life, so a change of tempo, swing or scale
    // carries on from the step already scheduled instead of restarting the grid.
    let sched = droneSequencerSchedulerRef.current;
    if (!sched) sched = droneSequencerSchedulerRef.current = new StepScheduler({ stepDuration: stepLength, onStep: playSeqStep });
    sched.opts.stepDuration = stepLength;
    sched.opts.onStep = playSeqStep;
    const poll = () => {
      // Read the context each time: a Reset makes a new one with its own clock.
      const c = audioContextRef.current;
      if (!c) return;
      if (!sched!.running || sched!.clock !== c) {
        sched!.clock = c;
        // Synced, it joins the scanner's steps if they are already running.
        const join = droneSequencerSyncToGlobal ? scannerClock.nextOn(c) : null;
        sched!.start(c.currentTime, (droneSequencerLastStepRef.current + 1) % 16, join === null ? undefined : Math.max(0, join - c.currentTime));
      }
      try { sched!.poll(c.currentTime); } catch (err) { console.warn('Sequencer step', err); }
    };
    poll();
    const stopTicker = startTicker(poll);

    let animationFrameId: number;
    const draw = () => {
      let shown = -1;
      const now = audioContextRef.current?.currentTime ?? 0;
      while (uiQueue.length && uiQueue[0].time <= now) shown = uiQueue.shift()!.step;
      if (shown >= 0 && !isBouncing()) setCurrentDroneStep(shown);
      animationFrameId = requestAnimationFrame(draw);
    };
    animationFrameId = requestAnimationFrame(draw);
    return () => { stopTicker(); cancelAnimationFrame(animationFrameId); };
  }, [isPlaying, isDroneSequencerEnabled, droneSequencerBpm, droneSequencerLinkToMatrix, scaleName, rootNoteIndex, adjustedScale, droneSequencerSwing, isSequencerGenerative, sequencerMutationRate, droneSequencerSyncToGlobal, bpm]);

  // Optical Synth Evolution Effect
  useEffect(() => {
    if (!isEvolving || !isPlaying) return;

    const stopEvolving = every(2500, () => {
      // Modulate optical synth parameters — round to keep values clean
      setScanSpeed(prev => {
        const delta = (Math.random() - 0.5) * 0.05 * mutationAmount;
        return Math.round(Math.max(0.01, Math.min(2, prev + delta)) * 10) / 10;
      });

      setBaseFreq(prev => evolveBaseFreq(prev, Math.random(), mutationAmount));
      setFreqRange(prev => evolveFreqRange(prev, Math.random(), mutationAmount));

      setCutoffMod(prev => {
        const delta = (Math.random() - 0.5) * 500 * mutationAmount;
        return Math.round(Math.max(0, Math.min(10000, prev + delta)));
      });

      setScanScale(prev => {
        const delta = (Math.random() - 0.5) * 0.1 * mutationAmount;
        return Math.round(Math.max(0.1, Math.min(5, prev + delta)) * 10) / 10;
      });
    });

    return stopEvolving;
  }, [isEvolving, isPlaying, mutationAmount]);

  // Drone Evolution Effect
  useEffect(() => {
    if (!isDroneEvolving || !isPlaying) return;

    const stopEvolving = every(2000, () => {
      // Modulate drone parameters slightly — round to keep values clean
      setDroneFilterCutoff(prev => {
        const delta = (Math.random() - 0.5) * 100 * droneEvolutionAmount;
        return Math.round(Math.max(100, Math.min(8000, prev + delta)));
      });

      setDroneSpread(prev => {
        const delta = (Math.random() - 0.5) * 0.1 * droneEvolutionAmount;
        return Math.round(Math.max(0, Math.min(1, prev + delta)) * 100) / 100;
      });

      setDroneLfoFreq(prev => {
        const delta = (Math.random() - 0.5) * 0.2 * droneEvolutionAmount;
        return Math.round(Math.max(0.01, Math.min(10, prev + delta)) * 10) / 10;
      });

      setDroneVoices(prev => prev.map(v => ({
        ...v,
        detune: Math.round(v.detune + (Math.random() - 0.5) * 4 * droneEvolutionAmount),
        pan: Math.round(Math.max(-1, Math.min(1, v.pan + (Math.random() - 0.5) * 0.1 * droneEvolutionAmount)) * 100) / 100
      })));
    });

    return stopEvolving;
  }, [isDroneEvolving, isPlaying, droneEvolutionAmount]);

  // Visuals Evolution Effect
  useEffect(() => {
    if (!isVisualsEvolving || !isPlaying) return;

    const stopEvolving = every(3000, () => {
      // Modulate visual parameters
      if (visualColorMode === 'preset') {
        setVisualPalette(prev => prev.map(color => {
          // Subtle color shifting
          const r = parseInt(color.slice(1, 3), 16);
          const g = parseInt(color.slice(3, 5), 16);
          const b = parseInt(color.slice(5, 7), 16);
          
          const shift = () => (Math.random() - 0.5) * 10 * visualsEvolutionAmount;
          const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
          
          const newR = clamp(r + shift());
          const newG = clamp(g + shift());
          const newB = clamp(b + shift());
          
          return `#${newR.toString(16).padStart(2, '0')}${newG.toString(16).padStart(2, '0')}${newB.toString(16).padStart(2, '0')}`;
        }));
      }

      setQuantizeAmount(prev => {
        const delta = (Math.random() - 0.5) * 0.05 * visualsEvolutionAmount;
        return Math.round(Math.max(0, Math.min(1, prev + delta)) * 100) / 100;
      });

      // Occasionally cycle background filter
      if (Math.random() < 0.1 * visualsEvolutionAmount) {
        setVisualBackgroundFilter(BACKGROUND_FILTERS[Math.floor(Math.random() * BACKGROUND_FILTERS.length)].id);
      }
    });

    return stopEvolving;
  }, [isVisualsEvolving, isPlaying, visualsEvolutionAmount, visualColorMode]);

  // Linked Evolution Logic
  useEffect(() => {
    if (!isEvolutionLinked) return;
    
    // If linked, sync all evolution states and amounts to the visuals one
    setIsEvolving(isVisualsEvolving);
    setIsDroneEvolving(isVisualsEvolving);
    setIsSequencerGenerative(isVisualsEvolving);
    
    setMutationAmount(visualsEvolutionAmount);
    setDroneEvolutionAmount(visualsEvolutionAmount);
    setSequencerMutationRate(visualsEvolutionAmount);
  }, [isEvolutionLinked, isVisualsEvolving, visualsEvolutionAmount]);

  // Every video plays through the master bus; the toggle puts the scanner's effects first (PLAN 10)
  useEffect(() => {
    const ctx = audioContextRef.current, video = videoRef.current;
    const target = isVideoAudioRouted ? characterNodesRef.current?.input : masterGainRef.current;
    if (!ctx || !video || !target) return;
    return routeVideoSound(ctx, video, target, isVideoAudioRouted ? 1 / patchTrim : 1);
  }, [isVideoAudioRouted, patchTrim, videoUrl, mediaType, isWebcamActive, isLoaded]);

  // Draw Visualizer
  useEffect(() => {
    const visualizerCanvas = visualizerCanvasRef.current;
    if (!visualizerCanvas || !analyserRef.current) return;

    const ctx = visualizerCanvas.getContext('2d');
    if (!ctx) return;

    const bufferLength = analyserRef.current.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    let animationFrameId: number;
    const draw = () => {
      animationFrameId = requestAnimationFrame(draw);
      if (!isPlaying) {
        ctx.clearRect(0, 0, visualizerCanvas.width, visualizerCanvas.height);
        return;
      }
      analyserRef.current!.getByteFrequencyData(dataArray);

      ctx.clearRect(0, 0, visualizerCanvas.width, visualizerCanvas.height);
      const barWidth = (visualizerCanvas.width / bufferLength) * 2.5;
      let x = 0;

      for (let i = 0; i < bufferLength; i++) {
        const barHeight = (dataArray[i] / 255) * visualizerCanvas.height;
        ctx.fillStyle = `rgba(29, 29, 31, ${dataArray[i] / 255 * 0.5})`;
        ctx.fillRect(x, visualizerCanvas.height - barHeight, barWidth, barHeight);
        x += barWidth + 1;
      }
    };

    draw();
    return () => {
      if (animationFrameId) cancelAnimationFrame(animationFrameId);
    };
  }, [isLoaded, isPlaying]);

  // Keyboard Listeners
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !showSettings && !keyIsTaken(e)) {
        e.preventDefault();
        // Start the audio inside the key press, or the UI says playing and nothing sounds.
        initAudio();
        setIsPlaying(prev => !prev);
      }
      if (e.key.toLowerCase() === 'e' && !showSettings && !keyIsTaken(e)) {
        setIsEvolving(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showSettings, initAudio]);

  return (
    <div ref={appContainerRef} className="min-h-screen text-white font-sans selection:bg-black selection:text-white overflow-hidden flex flex-col relative">
      {/* The audio stopped behind the player's back: iOS after a call or a lock, or a
          browser that would not start it without a tap (PLAN 8). One tap resumes it. */}
      {isPlaying && audioState !== 'running' && (
        <button
          type="button"
          data-testid="audio-state"
          data-state={audioState}
          onClick={() => { void initAudio(); }}
          className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-[200] min-h-12 max-w-[calc(100vw-2rem)] px-6 py-3 rounded-full bg-black/85 backdrop-blur-xl border border-amber-300/40 text-amber-100 text-sm font-bold whitespace-nowrap shadow-[0_0_32px_rgba(251,191,36,0.3)] flex items-center gap-3"
        >
          <span className="w-2 h-2 shrink-0 rounded-full bg-amber-300 animate-pulse" aria-hidden="true" />
          <span>{audioState === 'interrupted' ? 'Sound interrupted' : 'Sound paused'} · Tap to resume</span>
        </button>
      )}
      {/* Dedicated Psychedelic Background Layers */}
      <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden bg-[#020617]">
        <motion.div 
          className="absolute inset-[-30%] bg-psychedelic animate-slow-hue opacity-60" 
          style={{ willChange: 'transform', mixBlendMode: 'screen' }}
          animate={{
            scale: [1, 1.15, 1.1, 1.25, 1],
            rotate: [0, 10, -10, 5, 0],
            x: ["-3%", "3%", "-1%", "2%", "-3%"],
            y: ["-2%", "1%", "2%", "-1%", "-2%"],
          }}
          transition={{
            duration: 90,
            repeat: Infinity,
            ease: "linear"
          }}
        />
        <motion.div 
          className="absolute inset-[-30%] bg-psychedelic animate-slow-hue opacity-50" 
          style={{ willChange: 'transform', animationDelay: '-30s', mixBlendMode: 'multiply' }}
          animate={{
            scale: [1.2, 1, 1.25, 1.1, 1.2],
            rotate: [0, -10, 10, -5, 0],
            x: ["2%", "-2%", "1%", "-3%", "2%"],
            y: ["1%", "-2%", "-1%", "2%", "1%"],
          }}
          transition={{
            duration: 110,
            repeat: Infinity,
            ease: "linear"
          }}
        />
        <motion.div 
          className="absolute inset-[-30%] bg-psychedelic animate-slow-hue opacity-30" 
          style={{ willChange: 'transform', animationDelay: '-60s', mixBlendMode: 'multiply' }}
          animate={{
            scale: [1.1, 1.2, 1, 1.15, 1.1],
            rotate: [-5, 5, -5, 5, -5],
            x: ["-1%", "2%", "-2%", "1%", "-1%"],
            y: ["1%", "-1%", "2%", "-1%", "1%"],
          }}
          transition={{
            duration: 130,
            repeat: Infinity,
            ease: "linear"
          }}
        />
      </div>

      <div className="relative z-10 flex flex-col min-h-screen">
        {/* Background Media - Layered (no AnimatePresence to avoid remounting canvases) */}
        <div className={`fixed inset-0 z-[5] ${!(image || videoUrl || isWebcamActive) ? 'pointer-events-none' : ''}`} style={recordingFrame ? viewfinder(recordingFrame.w, recordingFrame.h) : undefined}>
            {/* Webcam layer - rendered on top when active */}
            {isWebcamActive && (
              <video
                ref={(el) => {
                  webcamVideoRef.current = el;
                  // Assign stream immediately when element mounts
                  if (el && webcamStreamRef.current && !el.srcObject) {
                    el.srcObject = webcamStreamRef.current;
                    el.play().catch(() => {});
                  }
                }}
                autoPlay
                playsInline
                muted
                className={`absolute inset-0 w-full h-full object-cover opacity-90 cursor-crosshair transition-opacity duration-300 ${isWebcamReady ? 'opacity-90' : 'opacity-0'}`}
                style={{ filter: backgroundFilterCss(visualBackgroundFilter, 'webcam'), zIndex: 2 }}
                onPlaying={() => {
                  // Webcam is producing frames — now safe to show it and clear old media
                  setIsWebcamReady(true);
                  setImage(null);
                  setVideoUrl(null);
                }}
                onMouseMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  mousePosRef.current = {
                    x: (e.clientX - rect.left) / rect.width,
                    y: (e.clientY - rect.top) / rect.height
                  };
                }}
                onMouseLeave={() => {
                  mousePosRef.current = null;
                }}
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const x = (e.clientX - rect.left) / rect.width;
                  const y = (e.clientY - rect.top) / rect.height;
                  setScanCenterX(x);
                  setScanCenterY(y);
                }}
              />
            )}
            {/* Image layer - visible when no webcam, or as underlay while webcam loads */}
            {mediaType === 'image' && image && (
              <img
                ref={imageRef}
                src={image}
                alt="Background"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover opacity-80 cursor-crosshair"
                style={{ filter: backgroundFilterCss(visualBackgroundFilter), zIndex: 1 }}
                onMouseMove={(e) => {
                  if (isWebcamReady) return; // Don't handle mouse when webcam is covering
                  const rect = e.currentTarget.getBoundingClientRect();
                  mousePosRef.current = {
                    x: (e.clientX - rect.left) / rect.width,
                    y: (e.clientY - rect.top) / rect.height
                  };
                }}
                onMouseLeave={() => {
                  mousePosRef.current = null;
                }}
                onClick={(e) => {
                  if (isWebcamReady) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const x = (e.clientX - rect.left) / rect.width;
                  const y = (e.clientY - rect.top) / rect.height;
                  setScanCenterX(x);
                  setScanCenterY(y);
                }}
                onLoad={(e) => {
                  imageLoadsRef.current++;
                  const img = e.currentTarget;
                  const canvas = canvasRef.current;
                  if (canvas && !isRecording) { // it is the recording's canvas, which must keep its shape
                    canvas.width = img.naturalWidth;
                    canvas.height = img.naturalHeight;
                    const ctx = canvas.getContext('2d');
                    ctx?.drawImage(img, 0, 0);
                  }
                }}
              />
            )}
            {/* Video layer */}
            {!isWebcamActive && mediaType === 'video' && videoUrl && (
              <video
                ref={videoRef}
                src={videoUrl}
                loop
                playsInline
                autoPlay
                crossOrigin="anonymous"
                className="absolute inset-0 w-full h-full object-cover opacity-80 cursor-crosshair"
                style={{ filter: backgroundFilterCss(visualBackgroundFilter), zIndex: 1 }}
                onMouseMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  mousePosRef.current = {
                    x: (e.clientX - rect.left) / rect.width,
                    y: (e.clientY - rect.top) / rect.height
                  };
                }}
                onMouseLeave={() => {
                  mousePosRef.current = null;
                }}
                onCanPlay={(e) => {
                  if (isPlaying) {
                    const video = e.currentTarget;
                    if (video.paused) {
                      video.play().catch(err => {
                        console.warn("Autoplay blocked or failed:", err);
                      });
                    }
                  }
                }}
                onLoadedMetadata={(e) => setVideoDuration(e.currentTarget.duration)}
                onError={(e) => {
                  const video = e.currentTarget;
                  console.error("Video play error:", video.error?.message || "Unknown error", "Source:", video.src);
                  setError(`Video play error: ${video.error?.message || "The element has no supported sources."}`);
                }}
                onTimeUpdate={(e) => {
                  const video = e.currentTarget;
                  setVideoCurrentTime(video.currentTime);

                  // Handle loop range
                  const start = (videoRange[0] / 100) * video.duration;
                  const end = (videoRange[1] / 100) * video.duration;
                  if (video.currentTime >= end) {
                    video.currentTime = start;
                  }
                  if (video.currentTime < start) {
                    video.currentTime = start;
                  }
                }}
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const x = (e.clientX - rect.left) / rect.width;
                  const y = (e.clientY - rect.top) / rect.height;
                  setScanCenterX(x);
                  setScanCenterY(y);
                }}
              />
            )}
            {/* Canvases and ScanningVisuals persist across media transitions */}
            <canvas ref={canvasRef} width={1280} height={720} style={{ position: 'absolute', left: '-9999px', top: '-9999px', pointerEvents: 'none' }} />
            <canvas ref={samplingCanvasRef} width={640} height={360} className="hidden" />

            {/* Scan Points Visualization - Optimized Canvas Component */}
            {isVisualsEnabled && (
              <ScanningVisuals
                pointsRef={scanPointsRef}
                canvasRef={visualsCanvasRef}
                width={isPerformanceMode ? 320 : 640}
                height={isPerformanceMode ? 180 : 360}
                isPlaying={isPlaying}
                transparency={0.6}
                palette={visualColorMode === 'auto' ? autoPalette : (visualColorMode === 'preset' ? visualPalette : [])}
                trippy={0}
                subtle={0}
                performanceMode={isPerformanceMode}
                pointSize={scanPointSize}
              />
            )}
            {isVisualsEnabled && isScannerHeard && legend.names && (
              <NoteNames pointsRef={scanPointsRef} width={isPerformanceMode ? 320 : 640} height={isPerformanceMode ? 180 : 360} />
            )}
        </div>

      {/* Header */}
      <header
        className="px-4 py-2 flex flex-col lg:flex-row justify-between items-center gap-3 border-b border-white/10 bg-[#0f172a]/80 backdrop-blur-xl z-20 relative"
      >
        <div className="flex items-center gap-3 w-full lg:w-auto justify-between lg:justify-start">
          <div className="flex items-center gap-2.5">
            <img src="/icon.svg" alt="" width={36} height={36} className="w-9 h-9 shrink-0" />
            <div>
              <h1 className="text-lg font-black tracking-tighter uppercase text-white leading-none">Chromesthesia</h1>
              <p className="text-[10px] text-white/40 uppercase tracking-[0.4em] font-bold mt-0.5">Optical Synthesizer</p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center lg:justify-end gap-2 sm:gap-3 w-full lg:w-auto">
          {/* Streamlined Global Bar */}
          <div className="flex items-center gap-1 bg-white/5 p-1 rounded-xl border border-white/10 shadow-inner">
            <div className="flex items-center gap-1.5 px-1.5">
              <button 
                onClick={async () => {
                  await initAudio();
                  if (!isPlaying) {
                    trackPlaybackStart({ synthMatrix: true, drone: isDroneEnabled, sequencer: isSequencerEnabled });
                  } else {
                    trackPlaybackStop();
                  }
                  setIsPlaying(!isPlaying);
                }}
                className={`w-8 h-8 rounded-full flex items-center justify-center transition-all duration-300 ${
                  isPlaying
                    ? 'bg-pedal-accent text-white shadow-[0_0_12px_rgba(255,59,48,0.4)]'
                    : 'bg-white/10 text-white/20 hover:bg-white/20'
                }`}
                title={isPlaying ? "Stop" : "Play"}
              >
                {isPlaying ? <Square className="w-3.5 h-3.5" /> : <Play className="w-4 h-4" />}
              </button>

              <button 
                onClick={handleReset}
                className="w-7 h-7 flex items-center justify-center hover:bg-white/5 rounded-full transition-colors text-white/20 hover:text-white"
                title="Reset Optical Synth"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>

              <div className="flex items-center bg-white/5 rounded-full border border-white/10 p-0.5">
                <button
                  onClick={() => isRecording ? stopRecording() : startRecording()}
                  className={`w-7 h-7 flex items-center justify-center rounded-full transition-all ${
                    isRecording
                      ? 'bg-red-500 text-white shadow-lg animate-pulse'
                      : 'hover:bg-white/5 text-white/20 hover:text-red-500'
                  }`}
                  title={isRecording ? "Stop Recording" : "Start Recording"}
                >
                  <Circle className={`w-3.5 h-3.5 ${isRecording ? 'fill-current' : ''}`} />
                </button>
                {isRecording && (
                  <span className="text-[10px] font-mono font-bold text-red-400 px-1.5 tabular-nums min-w-[36px] text-center">
                    {formatRecordingTime(recordingElapsed)}
                  </span>
                )}
                <div className="w-px h-3 bg-white/10 mx-0.5" />
                <button aria-expanded={showRecordingSettings}
                  onClick={() => { setShowRecordingSettings(!showRecordingSettings); if (!showRecordingSettings) trackPanelOpen('recording'); }}
                  className={`w-7 h-7 flex items-center justify-center rounded-full transition-all ${
                    showRecordingSettings
                      ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/20'
                      : 'hover:bg-white/5 text-white/20 hover:text-white'
                  }`}
                  title="Recording Settings"
                >
                  <Settings2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="w-px h-5 bg-white/10" />

            <div className="flex items-center gap-2 px-2">
              <button aria-label="Mute" aria-pressed={isMuted || volume === 0} 
                onClick={() => setIsMuted(!isMuted)} 
                className="text-white/40 hover:text-white transition-colors flex items-center justify-center h-7 w-7"
              >
                {isMuted || volume === 0 ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              </button>
              <div className="flex items-center h-7">
                <input aria-label="Master volume" 
                  type="range" 
                  min="0" 
                  max="1" 
                  step="0.01" 
                  value={volume} 
                  onChange={(e) => setVolume(parseFloat(e.target.value))}
                  className="w-14 sm:w-16 h-1 bg-white/10 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                />
              </div>
            </div>

            <div className="w-px h-5 bg-white/10" />

            <div className="hidden xl:flex items-center px-1.5">
              <div className="w-20 h-5 relative bg-white/5 rounded-md overflow-hidden border border-white/10">
                <canvas ref={visualizerCanvasRef} id="visualizer" width="80" height="20" className="w-full h-full opacity-50" />
              </div>
            </div>

            <div className="w-px h-5 bg-white/10" />

            <div className="flex flex-col items-end px-2 min-w-[44px] justify-center h-7">
              <span className="text-[10px] font-mono text-white/20 uppercase tracking-widest font-bold leading-none mb-0.5">Phase</span>
              <span ref={phaseRef} className="text-[10px] font-mono font-medium tabular-nums text-white leading-none">
                {Math.floor(scanTime)}
              </span>
            </div>
          </div>

          {/* Streamlined Module Toggles */}
          <div className="flex items-center gap-1 bg-white/5 p-1 rounded-xl border border-white/10">
            {/* Synth Matrix */}
            <div className={`flex items-center rounded-lg transition-all duration-300 overflow-hidden ${
              showSettings 
                ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/20' 
                : 'bg-transparent text-white/40'
            }`}>
              <button aria-pressed={isSynthMatrixEnabled} 
                onClick={async () => {
                  const nextState = !isSynthMatrixEnabled;
                  setIsSynthMatrixEnabled(nextState);
                  if (nextState && !isPlaying) {
                    await initAudio();
                    setIsPlaying(true);
                  }
                }}
                className={`px-2 py-2 hover:bg-white/10 transition-colors border-r ${showSettings ? 'border-white/10' : 'border-white/5'}`}
                title="Toggle Optical Synth"
              >
                <div className={`w-1.5 h-1.5 rounded-full transition-all duration-500 ${isSynthMatrixEnabled ? 'bg-white animate-pulse' : 'bg-white/20'}`} />
              </button>
              <button aria-expanded={showSettings} 
                onClick={() => { setShowSettings(!showSettings); if (!showSettings) trackPanelOpen('settings'); }}
                className="px-2.5 py-2 flex items-center gap-1.5 hover:bg-white/10 transition-colors"
                title="Optical Settings"
              >
                <Settings2 className="w-3 h-3 opacity-70" />
                <span className="text-[10px] font-black uppercase tracking-widest">Optical</span>
              </button>
            </div>

            {/* Drone Unit */}
            <div className={`flex items-center rounded-lg transition-all duration-300 overflow-hidden ${
              showDroneModule 
                ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/20' 
                : 'bg-transparent text-white/40'
            }`}>
              <button aria-pressed={isDroneEnabled} 
                onClick={async () => {
                  const nextState = !isDroneEnabled;
                  setIsDroneEnabled(nextState);
                  // When disabling drone, also stop the sequencer
                  if (!nextState) setIsDroneSequencerEnabled(false);
                  if (nextState && !isPlaying) {
                    await initAudio();
                    setIsPlaying(true);
                  }
                }}
                className={`px-2 py-2 hover:bg-white/10 transition-colors border-r ${showDroneModule ? 'border-white/10' : 'border-white/5'}`}
                title="Toggle Drone"
              >
                <div className={`w-1.5 h-1.5 rounded-full transition-all duration-500 ${isDroneEnabled ? 'bg-white animate-pulse' : 'bg-white/20'}`} />
              </button>
              <button aria-expanded={showDroneModule} 
                onClick={() => { setShowDroneModule(!showDroneModule); if (!showDroneModule) trackPanelOpen('drone'); }}
                className="px-2.5 py-2 flex items-center gap-1.5 hover:bg-white/10 transition-colors"
                title="Drone Settings"
              >
                <Layers className="w-3 h-3 opacity-70" />
                <span className="text-[10px] font-black uppercase tracking-widest">Drone</span>
              </button>
            </div>

            {/* Drone Seq */}
            <div className={`flex items-center rounded-lg transition-all duration-300 overflow-hidden ${
              showSequencerModule 
                ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/20' 
                : 'bg-transparent text-white/40'
            }`}>
              <button aria-pressed={isDroneSequencerEnabled} 
                onClick={async () => {
                  const nextState = !isDroneSequencerEnabled;
                  setIsDroneSequencerEnabled(nextState);
                  if (nextState && !isPlaying) {
                    await initAudio();
                    setIsPlaying(true);
                  }
                }}
                className={`px-2 py-2 hover:bg-white/10 transition-colors border-r ${showSequencerModule ? 'border-white/10' : 'border-white/5'}`}
                title="Toggle Sequencer"
              >
                <div className={`w-1.5 h-1.5 rounded-full transition-all duration-500 ${isDroneSequencerEnabled ? 'bg-white animate-pulse' : 'bg-white/20'}`} />
              </button>
              <button aria-expanded={showSequencerModule} 
                onClick={() => { setShowSequencerModule(!showSequencerModule); if (!showSequencerModule) trackPanelOpen('sequencer'); }}
                className="px-2.5 py-2 flex items-center gap-1.5 hover:bg-white/10 transition-colors"
                title="Sequencer Settings"
              >
                <Zap className="w-3 h-3 opacity-70" />
                <span className="text-[10px] font-black uppercase tracking-widest">Seq</span>
              </button>
            </div>

            {/* Visuals Settings */}
            <div className={`flex items-center rounded-lg transition-all duration-300 overflow-hidden ${
              showVisualsModule
                ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/20'
                : 'bg-transparent text-white/40'
            }`}>
              <button
                onClick={() => setIsVisualsEnabled(!isVisualsEnabled)}
                className={`px-2 py-2 hover:bg-white/10 transition-colors border-r ${showVisualsModule ? 'border-white/10' : 'border-white/5'}`}
                title={isVisualsEnabled ? 'Hide Scan Overlay' : 'Show Scan Overlay'}
              >
                <Eye className={`w-3 h-3 transition-all duration-300 ${isVisualsEnabled ? 'opacity-100' : 'opacity-30'}`} />
              </button>
              <button aria-expanded={showVisualsModule}
                onClick={() => { setShowVisualsModule(!showVisualsModule); if (!showVisualsModule) trackPanelOpen('visuals'); }}
                className="px-2.5 py-2 flex items-center gap-1.5 hover:bg-white/10 transition-colors"
                title="Visual Settings"
              >
                <Sparkles className="w-3 h-3 opacity-70" />
                <span className="text-[10px] font-black uppercase tracking-widest">Visuals</span>
              </button>
            </div>

            <div className="w-px h-5 bg-white/10 mx-0.5" />

            {/* Performance Mode */}
            <motion.button 
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={() => {
                setIsPerformanceMode(true);
                setShowSettings(true);
                setShowDroneModule(true);
                setShowSequencerModule(true);
                setShowVisualsModule(true);
                setShowMixer(true);
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all duration-300 bg-white/5 text-white/40 hover:bg-white/10"
            >
              <Activity className="w-3 h-3" />
              <span className="text-[10px] font-black uppercase tracking-widest">Perf</span>
            </motion.button>

            {isPerformanceMode && (
              <motion.button
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                onClick={closeAllPanels}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 text-white/40 hover:bg-white/10 hover:text-white transition-all duration-300"
                title="Close All Panels"
              >
                <XCircle className="w-3 h-3" />
                <span className="text-[10px] font-black uppercase tracking-widest">Close All</span>
              </motion.button>
            )}

            {/* Mixer */}
            <motion.button aria-expanded={showMixer} 
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => { setShowMixer(!showMixer); if (!showMixer) trackPanelOpen('mixer'); }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all duration-300 ${
                showMixer 
                  ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/20' 
                  : 'bg-white/10 text-white/40 hover:bg-white/20'
              }`}
            >
              <Sliders className="w-3 h-3" />
              <span className="text-[10px] font-black uppercase tracking-widest">Mixer</span>
            </motion.button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <motion.main 
        animate={{ 
          scale: [1, 1.005, 1],
        }}
        transition={{ 
          duration: 10, 
          repeat: Infinity, 
          ease: "easeInOut" 
        }}
        className="flex-1 relative flex flex-col items-center justify-center p-4 z-10 overflow-hidden pointer-events-none"
      >
        <AnimatePresence mode="wait">
          {(!image && !videoUrl && !isWebcamActive) ? null : (
            <div className="w-full h-full flex flex-col items-center justify-end pb-12">
              {/* Video Scrubber */}
              {mediaType === 'video' && videoUrl && (
                <motion.div 
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="pointer-events-auto mb-6 w-full max-w-2xl bg-black/75 p-6 rounded-3xl border border-white/10"
                >
                  <div className="flex flex-col gap-4">
                    <div className="flex justify-between items-center text-[10px] text-white/80 uppercase tracking-widest">
                      <div className="flex items-center gap-4">
                        <span>Video Loop Range</span>
                        <button aria-pressed={isVideoAudioRouted} 
                          onClick={() => setIsVideoAudioRouted(!isVideoAudioRouted)}
                          className={`px-2 py-0.5 rounded border transition-colors ${isVideoAudioRouted ? 'bg-synth-accent/20 border-synth-accent text-synth-accent' : 'border-white/10 hover:bg-white/5'}`}
                        >
                          Route Audio to Effects: {isVideoAudioRouted ? 'ON' : 'OFF'}
                        </button>
                      </div>
                      <div className="flex items-center gap-4">
                        <span className="font-mono">
                          {Math.round((videoRange[0] / 100) * videoDuration * 10) / 10}s - {Math.round((videoRange[1] / 100) * videoDuration * 10) / 10}s
                        </span>
                      </div>
                    </div>
                    
                    <div className="relative h-6 flex items-center">
                      {/* Track */}
                      <div className="absolute inset-0 h-1 bg-white/20 rounded-full my-auto" />
                      
                      {/* Active Range */}
                      <div 
                        className="absolute h-1 bg-white/40 rounded-full my-auto"
                        style={{ 
                          left: `${videoRange[0]}%`, 
                          width: `${videoRange[1] - videoRange[0]}%` 
                        }}
                      />
                      
                      {/* Playhead */}
                      <div 
                        className="absolute h-full w-0.5 bg-white z-10 transition-all duration-100"
                        style={{ left: `${(videoCurrentTime / videoDuration) * 100}%` }}
                      />

                      {/* Start Handle */}
                      <input aria-label="Loop start, percent of the video" 
                        type="range"
                        min="0"
                        max="100"
                        value={videoRange[0]}
                        onChange={(e) => {
                          const val = Math.min(parseFloat(e.target.value), videoRange[1] - 1);
                          setVideoRange([val, videoRange[1]]);
                          if (videoRef.current) {
                            videoRef.current.currentTime = (val / 100) * videoDuration;
                          }
                        }}
                        className="loop-handle absolute inset-0 my-auto w-full z-20"
                      />
                      
                      {/* End Handle */}
                      <input aria-label="Loop end, percent of the video" 
                        type="range"
                        min="0"
                        max="100"
                        value={videoRange[1]}
                        onChange={(e) => {
                          const val = Math.max(parseFloat(e.target.value), videoRange[0] + 1);
                          setVideoRange([videoRange[0], val]);
                        }}
                        className="loop-handle absolute inset-0 my-auto w-full z-20"
                      />
                    </div>
                  </div>
                </motion.div>
              )}

            </div>
          )}
        </AnimatePresence>
        {firstRun.showStart && (
          <TapToPlay
            onPlay={async () => {
              await initAudio();
              trackPlaybackStart({ synthMatrix: true, drone: isDroneEnabled, sequencer: isSequencerEnabled });
              setIsPlaying(true);
            }}
          />
        )}
        {firstRun.showHints && (
          <FirstHints
            onClose={() => firstRun.closeHints('closed')}
            onLucky={() => { firstRun.closeHints('lucky'); void handleFeelingLucky(); }}
            onPick={() => { void initAudio(); }}
            onFile={(e) => {
              if (!e.target.files?.length) return;
              firstRun.playWhenLoaded();
              handleMediaUpload(e);
              firstRun.closeHints('own_media');
            }}
          />
        )}
        {!firstRun.isFirstRun && !firstRun.showHints && <ConsentCard />}
      </motion.main>
      {isVisualsEnabled && isScannerHeard && (
        <SoundLegend
          legend={legend} hintsUp={firstRun.showHints} mappings={voiceMappings} enabled={voicesOn}
          pitchMode={pitchMode} pitchModSemis={pitchModSemis} freqMod={freqMod} freqRange={freqRange} hueWheel={hueWheel} colourMode={colourMode}
          rootNoteIndex={rootNoteIndex} scale={(isScaleLocked || isSequencerEnabled) && quantizeAmount > 0 ? adjustedScale : null}
        />
      )}

      {/* Footer Info */}
      <div className="relative z-20">
        <AnimatePresence>
          {showManual && (
            <motion.div role="region" aria-label="Guide" tabIndex={-1}
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden w-full glass-dark border-t border-white/10"
            >
              <PanelKeys onClose={() => setShowManual(false)} />
              <div className="max-w-7xl mx-auto p-8 relative">
                <button aria-label="Close the guide" 
                  onClick={() => setShowManual(false)}
                  className="absolute top-8 right-8 w-10 h-10 flex items-center justify-center bg-white/5 hover:bg-white/10 rounded-full transition-colors text-white/40 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
                <div className="flex items-center gap-4 mb-12">
                  <div className="w-12 h-12 bg-synth-accent rounded-2xl flex items-center justify-center shadow-lg shadow-synth-accent/20">
                    <BookOpen className="text-white w-6 h-6" />
                  </div>
                  <div>
                    <h2 className="text-3xl font-black uppercase tracking-tighter text-white">Synesthchroming for beginners</h2>
                    <p className="text-[10px] text-synth-accent uppercase tracking-[0.4em] font-bold">Comprehensive Guide & Operational Manual</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
                  <div className="glass-dark rounded-3xl p-8 space-y-4 border border-white/5">
                    <div className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center">
                      <Play className="w-5 h-5 text-synth-accent" />
                    </div>
                    <h3 className="text-lg font-black uppercase tracking-tighter text-white">Getting Started</h3>
                    <p className="text-xs text-white/70 leading-relaxed font-medium">
                      Load an image, video, or activate your webcam to provide visual input. Press the **Play** button to engage the scanning engine. Use the **Master Mixer** to balance the levels between the Optical Synth, Drone Unit, and Poly Sequencer.
                    </p>
                  </div>

                  <div className="glass-dark rounded-3xl p-8 space-y-4 border border-white/5">
                    <div className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center">
                      <Cpu className="w-5 h-5 text-emerald-400" />
                    </div>
                    <h3 className="text-lg font-black uppercase tracking-tighter text-white">Core Modules</h3>
                    <p className="text-xs text-white/70 leading-relaxed font-medium">
                      **Optical Synth**: Translates pixels into 4, 8 or 16 voices (Picture to Sound in the Optical panel picks how: by colour or by height). **Drone Unit**: Generates evolving atmospheric textures. **Poly Sequencer**: Creates rhythmic patterns and melodies synced to the global BPM.
                    </p>
                  </div>

                  <div className="glass-dark rounded-3xl p-8 space-y-4 border border-white/5">
                    <div className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center">
                      <Zap className="w-5 h-5 text-yellow-400" />
                    </div>
                    <h3 className="text-lg font-black uppercase tracking-tighter text-white">Evolution Engine</h3>
                    <p className="text-xs text-white/70 leading-relaxed font-medium">
                      Engage the **Evolution** controls to add organic mutation to your patches. When **Link All Evolution** is active, all modules synchronize their generative behavior to the Visuals Evolution settings for a cohesive sonic journey.
                    </p>
                  </div>

                  <div className="glass-dark rounded-3xl p-8 space-y-4 border border-white/5">
                    <div className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center">
                      <Sparkles className="w-5 h-5 text-purple-400" />
                    </div>
                    <h3 className="text-lg font-black uppercase tracking-tighter text-white">Tips & Tricks</h3>
                    <ul className="space-y-3">
                      <li className="flex flex-col gap-1">
                        <span className="text-[10px] text-synth-accent font-black uppercase tracking-widest">High Contrast</span>
                        <p className="text-[10px] text-white/50 leading-tight">Use images with strong light/dark areas for dramatic rhythmic patterns.</p>
                      </li>
                      <li className="flex flex-col gap-1">
                        <span className="text-[10px] text-synth-accent font-black uppercase tracking-widest">AI Synergy</span>
                        <p className="text-[10px] text-white/50 leading-tight">Use "I'm Feeling Lucky" to generate a random hallucinogenic image and patch — no AI needed.</p>
                      </li>
                      <li className="flex flex-col gap-1">
                        <span className="text-[10px] text-synth-accent font-black uppercase tracking-widest">MIDI</span>
                        <p className="text-[10px] text-white/50 leading-tight">Connect it in the Mixer: the picture plays your DAW, and your knobs and keys play the picture.</p>
                      </li>
                      <li className="flex flex-col gap-1">
                        <span className="text-[10px] text-synth-accent font-black uppercase tracking-widest">Spectral Sculpting</span>
                        <p className="text-[10px] text-white/50 leading-tight">Adjust Scan Speed and Scale to find the "sweet spot" for each visual.</p>
                      </li>
                    </ul>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <footer
          className="p-8 flex justify-between items-center text-[10px] text-white/40 uppercase tracking-[0.3em] font-black border-t border-white/10 bg-[#0f172a]/80 backdrop-blur-xl relative"
        >
          <div className="flex items-center gap-8">
            <button aria-expanded={showManual} 
              onClick={() => setShowManual(!showManual)}
              className="flex items-center gap-2 hover:text-white transition-colors group"
            >
              <BookOpen className="w-3 h-3 group-hover:text-synth-accent transition-colors" />
              <span>Synesthchroming for beginners</span>
            </button>
            <div className="flex items-center gap-2">
              <button
                onClick={handleFeelingLucky}
                disabled={isGeneratingArt}
                className="flex items-center gap-2 px-4 py-2 rounded-full transition-all group shadow-sm active:scale-95 border border-white/10 hover:shadow-md disabled:opacity-60 disabled:cursor-not-allowed bg-white/5 text-white hover:bg-white/10"
              >
                <Sparkles className={`w-4 h-4 transition-transform ${isGeneratingArt ? 'animate-spin' : 'group-hover:rotate-12'}`} />
                <span className="font-black uppercase tracking-widest text-[10px]">
                  {isGeneratingArt ? 'Generating…' : "I'm Feeling Lucky"}
                </span>
              </button>
            </div>
            <a href="/privacy.html" target="_blank" rel="noopener" className="min-h-11 -my-2 flex items-center hover:text-white transition-colors">Privacy</a>
          </div>
          <div className="flex items-center gap-8">
            <button
              onClick={handleFeelingLucky}
              disabled={isGeneratingArt}
              className="text-white/20 font-bold hover:text-synth-accent transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isGeneratingArt ? 'Generating…' : 'Powered by Math and Rainbows'}
            </button>
            <span>Chromesthesia v2.5</span>
            <span>Optical Scanning Synthesizer</span>
          </div>
        </footer>
      </div>

      {/* Mixer Console Overlay */}
      <AnimatePresence>
        {showMixer && (
          <motion.div role="dialog" aria-label="Master mixer" tabIndex={-1} 
            initial={isPerformanceMode ? { opacity: 0, x: 100 } : { opacity: 0, y: 100 }}
            animate={isPerformanceMode ? { opacity: 1, x: 0 } : { opacity: 1, y: 0 }}
            exit={isPerformanceMode ? { opacity: 0, x: 100 } : { opacity: 0, y: 100 }}
            className={`menu-panel fixed top-0 right-0 bottom-0 sm:top-[calc(var(--header-h,0px)+8px)] sm:right-4 sm:bottom-4 w-full sm:w-[480px] lg:w-[500px] max-w-full bg-[#0f172a] sm:squircle p-4 sm:p-5 z-50 shadow-2xl flex flex-col border-l sm:border border-white/10 text-white ${isPerformanceMode ? 'sm:w-[260px] lg:w-[260px] !p-4' : ''}`}
            style={getPerfOffset(0)}
          >
            <PanelKeys onClose={() => setShowMixer(false)} />
            <div className={`flex justify-between items-center gap-2 ${isPerformanceMode ? 'mb-3' : 'mb-4 @sm:mb-5'}`}>
              <div className="flex items-center gap-3 @sm:gap-4 min-w-0">
                <div className={`${isPerformanceMode ? 'w-8 h-8' : 'w-10 h-10'} bg-emerald-500 rounded-xl flex items-center justify-center shadow-lg shadow-emerald-500/20`}>
                  <Sliders className={`text-white ${isPerformanceMode ? 'w-4 h-4' : 'w-6 h-6'}`} />
                </div>
                <div>
                  <h2 className={`${isPerformanceMode ? 'text-sm' : 'text-xl @sm:text-2xl'} font-black uppercase tracking-tighter text-white`}>Master Mixer</h2>
                  <p className={`text-[10px] text-emerald-400 uppercase font-bold ${isPerformanceMode ? 'tracking-[0.2em]' : 'tracking-[0.4em]'}`}>Signal Balance</p>
                </div>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <button role="switch" aria-checked={isPlaying} aria-label="Playing" 
                  onClick={async () => {
                    await initAudio();
                    setIsPlaying(!isPlaying);
                  }}
                  className={`menu-switch w-11 h-6 shrink-0 rounded-full relative transition-colors ${isPlaying ? 'bg-emerald-500' : 'bg-white/10'}`}
                >
                  <div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${isPlaying ? 'left-6' : 'left-1'}`} />
                </button>
                <button aria-label="Auto mix" 
                  onClick={autoMix}
                  className={`bg-emerald-500/20 hover:bg-emerald-500/40 text-emerald-400 rounded-full font-black uppercase tracking-widest border border-emerald-500/30 transition-all ${isPerformanceMode ? 'px-2 py-1 text-[10px]' : 'px-3 py-1.5 text-[10px]'}`}
                >
                  Auto
                </button>
                <button aria-label="Close the mixer" onClick={() => setShowMixer(false)} className="text-white/40 hover:text-white p-2 transition-colors">✕</button>
              </div>
            </div>

            <div className={`flex-1 overflow-y-auto pr-2 @sm:pr-4 custom-scrollbar ${isPerformanceMode ? 'space-y-4' : 'space-y-6'}`}>
              {/* Master Section */}
              <section className="grid grid-cols-1 gap-6">
                <div className={`bg-white/5 border border-white/10 space-y-6 ${isPerformanceMode ? 'p-6 rounded-2xl' : 'p-8 rounded-[32px]'}`}>
                  <div className="flex items-center gap-3 mb-2">
                    <Volume2 className="w-4 h-4 text-emerald-400" />
                    <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-white/60">Main Output</h3>
                  </div>
                  <div className="space-y-4">
                    <div className="flex justify-between text-[10px] font-black uppercase tracking-widest">
                      <span>Master Volume</span>
                      <span className="text-emerald-400">{(volume * 100).toFixed(0)}%</span>
                    </div>
                    <input aria-label="Master volume" 
                      type="range" min="0" max="1" step="0.01" value={volume}
                      onChange={(e) => setVolume(parseFloat(e.target.value))}
                      className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                    />
                  </div>
                </div>

                <HeadroomPanel
                  loudnessContour={loudnessContour} setLoudnessContour={setLoudnessContour}
                  autoLevel={autoLevel} setAutoLevel={setAutoLevel}
                  ceiling={limiterCeiling} setCeiling={setLimiterCeiling}
                  readReduction={() => outputStageRef.current && audioContextRef.current?.state === 'running' ? outputStageRef.current.reduction() : null}
                  readSounding={() => voiceStatesRef.current.filter(Boolean).length}
                  compact={isPerformanceMode}
                />

                <div className={`bg-white/5 border border-purple-500/20 space-y-6 ${isPerformanceMode ? 'p-6 rounded-2xl' : 'p-8 rounded-[32px]'}`}>
                  <div className="flex items-center gap-3 mb-2">
                    <Waves className="w-4 h-4 text-purple-400" />
                    <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-purple-300">Master Bus FX</h3>
                  </div>
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <div className="flex justify-between text-[10px] uppercase tracking-widest font-black text-white/30">
                        <span>Reverb</span>
                        <span className="text-purple-400">{(masterReverbSend * 100).toFixed(0)}%</span>
                      </div>
                      <input aria-label="Master reverb"
                        type="range" min="0" max="1" step="0.01" value={masterReverbSend}
                        onChange={(e) => setMasterReverbSend(parseFloat(e.target.value))}
                        className="w-full accent-purple-500/50"
                      />
                    </div>
                    <div className="space-y-2">
                      <div className="flex justify-between text-[10px] uppercase tracking-widest font-black text-white/30">
                        <span>Glue Compression</span>
                        <span className="text-purple-400">{(masterCompression * 100).toFixed(0)}%</span>
                      </div>
                      <input aria-label="Glue compression"
                        type="range" min="0" max="1" step="0.01" value={masterCompression}
                        onChange={(e) => setMasterCompression(parseFloat(e.target.value))}
                        className="w-full accent-purple-500/50"
                      />
                    </div>
                    <div className="space-y-2">
                      <div className="flex justify-between text-[10px] uppercase tracking-widest font-black text-white/30">
                        <span>Saturation</span>
                        <span className="text-purple-400">{(masterSaturation * 100).toFixed(0)}%</span>
                      </div>
                      <input aria-label="Master saturation"
                        type="range" min="0" max="1" step="0.01" value={masterSaturation}
                        onChange={(e) => setMasterSaturation(parseFloat(e.target.value))}
                        className="w-full accent-purple-500/50"
                      />
                    </div>
                    <div className="space-y-2">
                      <div className="flex justify-between text-[10px] uppercase tracking-widest font-black text-white/30">
                        <span>Filter Cutoff</span>
                        <span className="text-purple-400">
                          {masterFilterCutoff >= 0.99 ? 'Open' : `${Math.round(200 * Math.pow(100, masterFilterCutoff))}Hz`}
                        </span>
                      </div>
                      <input aria-label="Master filter cutoff" aria-valuetext={masterFilterCutoff >= 0.99 ? 'Open' : `${Math.round(200 * Math.pow(100, masterFilterCutoff))} hertz`}
                        type="range" min="0" max="1" step="0.01" value={masterFilterCutoff}
                        onChange={(e) => setMasterFilterCutoff(parseFloat(e.target.value))}
                        className="w-full accent-purple-500/50"
                      />
                    </div>
                  </div>
                </div>

                <div className={`bg-white/5 border border-white/10 space-y-6 ${isPerformanceMode ? 'p-6 rounded-2xl' : 'p-8 rounded-[32px]'}`}>
                  <div className="flex items-center gap-3 mb-2">
                    <Zap className="w-4 h-4 text-emerald-400" />
                    <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-white/60">Optical Scanning Synth</h3>
                  </div>
                  <div className="space-y-4">
                    <div className="flex justify-between text-[10px] font-black uppercase tracking-widest">
                      <span>Optical Gain</span>
                      <span className="text-emerald-400">{(synthMatrixVolume * 100).toFixed(0)}%</span>
                    </div>
                    <input aria-label="Optical gain" 
                      type="range" min="0" max="1" step="0.01" value={synthMatrixVolume}
                      onChange={(e) => setSynthMatrixVolume(parseFloat(e.target.value))}
                      className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                    />
                  </div>
                </div>

                <div className={`bg-white/5 border border-white/10 space-y-6 ${isPerformanceMode ? 'p-6 rounded-2xl' : 'p-8 rounded-[32px]'}`}>
                  <div className="flex items-center gap-3 mb-2">
                    <Layers className="w-4 h-4 text-emerald-400" />
                    <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-white/60">Drone Unit</h3>
                  </div>
                  <div className="space-y-6">
                    <div className="space-y-4">
                      <div className="flex justify-between text-[10px] font-black uppercase tracking-widest">
                        <span>Drone Gain</span>
                        <span className="text-emerald-400">{(droneMasterVolume * 100).toFixed(0)}%</span>
                      </div>
                      <input aria-label="Drone gain" 
                        type="range" min="0" max="1" step="0.01" value={droneMasterVolume}
                        onChange={(e) => setDroneMasterVolume(parseFloat(e.target.value))}
                        className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                      />
                    </div>
                    
                    <div className="grid grid-cols-1 gap-4 pt-4 border-t border-white/5">
                      <div className="space-y-2">
                        <div className="flex justify-between text-[10px] uppercase tracking-widest font-black text-white/30">
                          <span>Saturation</span>
                          <span className="text-emerald-400">{(droneSaturation * 100).toFixed(0)}%</span>
                        </div>
                        <input aria-label="Drone saturation" 
                          type="range" min="0" max="1" step="0.01" value={droneSaturation}
                          onChange={(e) => setDroneSaturation(parseFloat(e.target.value))}
                          className="w-full accent-emerald-500/50"
                        />
                      </div>
                      <div className="space-y-2">
                        <div className="flex justify-between text-[10px] uppercase tracking-widest font-black text-white/30">
                          <span>Reverb Send</span>
                          <span className="text-emerald-400">{(droneReverbSend * 100).toFixed(0)}%</span>
                        </div>
                        <input aria-label="Drone reverb send" 
                          type="range" min="0" max="1" step="0.01" value={droneReverbSend}
                          onChange={(e) => setDroneReverbSend(parseFloat(e.target.value))}
                          className="w-full accent-emerald-500/50"
                        />
                      </div>
                      <div className="space-y-2">
                        <div className="flex justify-between text-[10px] uppercase tracking-widest font-black text-white/30">
                          <span>Sub-Harmonic</span>
                          <span className="text-emerald-400">{(droneSubAmount * 100).toFixed(0)}%</span>
                        </div>
                        <input aria-label="Drone sub-harmonic" 
                          type="range" min="0" max="1" step="0.01" value={droneSubAmount}
                          onChange={(e) => setDroneSubAmount(parseFloat(e.target.value))}
                          className="w-full accent-emerald-500/50"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className={`bg-white/5 border border-white/10 space-y-6 ${isPerformanceMode ? 'p-6 rounded-2xl' : 'p-8 rounded-[32px]'}`}>
                  <div className="flex items-center gap-3 mb-2">
                    <BookOpen className="w-4 h-4 text-emerald-400" />
                    <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-white/60">Poly Sequencer</h3>
                  </div>
                  <div className="space-y-4">
                    <div className="flex justify-between text-[10px] font-black uppercase tracking-widest">
                      <span>Sequencer Master</span>
                      <span className="text-emerald-400">{(droneSequencerOverallVolume * 100).toFixed(0)}%</span>
                    </div>
                    <input aria-label="Sequencer master" 
                      type="range" min="0" max="1" step="0.01" value={droneSequencerOverallVolume}
                      onChange={(e) => setDroneSequencerOverallVolume(parseFloat(e.target.value))}
                      className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                    />
                  </div>
                </div>

                <div className={`bg-white/5 border border-white/10 space-y-6 ${isPerformanceMode ? 'p-6 rounded-2xl' : 'p-8 rounded-[32px]'}`}>
                  <div className="flex items-center gap-3 mb-2">
                    <Sparkles className="w-4 h-4 text-emerald-400" />
                    <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-white/60">Evolution Link</h3>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black uppercase tracking-widest text-white/40">Master Evolution</span>
                    <button role="switch" aria-checked={isVisualsEvolving} aria-label="Master evolution" 
                      onClick={() => setIsVisualsEvolving(!isVisualsEvolving)}
                      className={`menu-switch w-11 h-6 shrink-0 rounded-full relative transition-colors ${isVisualsEvolving ? 'bg-emerald-500' : 'bg-white/10'}`}
                    >
                      <div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${isVisualsEvolving ? 'left-6' : 'left-1'}`} />
                    </button>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black uppercase tracking-widest text-white/40">Link All Evolution</span>
                    <button role="switch" aria-checked={isEvolutionLinked} aria-label="Link all evolution" 
                      onClick={() => setIsEvolutionLinked(!isEvolutionLinked)}
                      className={`menu-switch w-11 h-6 shrink-0 rounded-full relative transition-colors ${isEvolutionLinked ? 'bg-emerald-500' : 'bg-white/10'}`}
                    >
                      <div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${isEvolutionLinked ? 'left-6' : 'left-1'}`} />
                    </button>
                  </div>
                  <p className="text-[10px] text-white/20 uppercase tracking-widest font-black leading-relaxed">
                    When linked, all modules evolve together based on the visuals evolution state.
                  </p>
                </div>
              </section>

              <MidiPanel midi={midi} compact={isPerformanceMode} />

              {/* Drone Voices Mixer */}
              <section className={isPerformanceMode ? 'space-y-4' : 'space-y-6'}>
                <div className="flex items-center gap-4">
                  <h3 className="text-[12px] font-black uppercase tracking-[0.3em] text-white/40">Drone Voices</h3>
                  <div className="flex-1 h-px bg-white/5" />
                </div>
                <div className={`grid gap-6 ${isPerformanceMode ? 'grid-cols-1' : 'grid-cols-2'}`}>
                  {droneVoices.map((voice, i) => (
                    <div key={i} className={`bg-white/5 border border-white/10 space-y-4 ${isPerformanceMode ? 'p-4 rounded-2xl' : 'p-6 rounded-3xl'}`}>
                      <div className="flex justify-between items-center">
                        <span className="text-[10px] font-black uppercase tracking-widest text-emerald-400">Voice {i + 1}</span>
                        <span className="text-[10px] font-black text-white/40">{(voice.volume * 100).toFixed(0)}%</span>
                      </div>
                      <input aria-label={`Drone voice ${i + 1} volume`} 
                        type="range" min="0" max="1" step="0.01" value={voice.volume}
                        onChange={(e) => {
                          const newVoices = [...droneVoices];
                          newVoices[i].volume = parseFloat(e.target.value);
                          setDroneVoices(newVoices);
                        }}
                        className="w-full h-1.5 bg-white/10 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                      />
                      <div className="flex justify-between text-[10px] uppercase tracking-tighter text-white/20">
                        <span>{voice.type}</span>
                        <span>{Math.round(voice.freq)}Hz</span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Sequencer Voices Mixer */}
              <section className={isPerformanceMode ? 'space-y-4' : 'space-y-6'}>
                <div className="flex items-center gap-4">
                  <h3 className="text-[12px] font-black uppercase tracking-[0.3em] text-white/40">Sequencer Voices</h3>
                  <div className="flex-1 h-px bg-white/5" />
                </div>
                <div className={`grid gap-6 ${isPerformanceMode ? 'grid-cols-1' : 'grid-cols-2'}`}>
                  {droneSequencerVoices.map((voice, i) => (
                    <div key={i} className={`bg-white/5 border border-white/10 space-y-4 ${isPerformanceMode ? 'p-4 rounded-2xl' : 'p-6 rounded-3xl'}`}>
                      <div className="flex justify-between items-center">
                        <span className="text-[10px] font-black uppercase tracking-widest text-emerald-400">{voice.name}</span>
                        <span className="text-[10px] font-black text-white/40">{(droneSequencerMasterVolumes[i] * 100).toFixed(0)}%</span>
                      </div>
                      <input aria-label={`${voice.name} volume`} 
                        type="range" min="0" max="1" step="0.01" value={droneSequencerMasterVolumes[i]}
                        onChange={(e) => {
                          const newVols = [...droneSequencerMasterVolumes];
                          newVols[i] = parseFloat(e.target.value);
                          setDroneSequencerMasterVolumes(newVols);
                        }}
                        className="w-full h-1.5 bg-white/10 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                      />
                      <div className="flex justify-between text-[10px] uppercase tracking-tighter text-white/20">
                        <span>{voice.type}</span>
                        <span>{voice.pitch.length} Steps</span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {showDroneModule && (
          <motion.div role="dialog" aria-label="Drone unit" tabIndex={-1} 
            initial={{ opacity: 0, x: 400 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 400 }}
            className={`menu-panel fixed top-0 right-0 bottom-0 sm:top-[calc(var(--header-h,0px)+8px)] sm:right-4 sm:bottom-4 w-full sm:w-[480px] lg:w-[500px] max-w-full bg-[#0f172a] sm:squircle p-4 sm:p-5 z-50 shadow-2xl flex flex-col border-l sm:border border-white/10 text-white ${isPerformanceMode ? 'sm:w-[260px] lg:w-[260px] !p-4' : ''}`}
            style={getPerfOffset(2)}
          >
            <PanelKeys onClose={() => setShowDroneModule(false)} />
            <div className={`flex justify-between items-center gap-2 ${isPerformanceMode ? 'mb-3' : 'mb-4 @sm:mb-5'}`}>
              <div className="flex items-center gap-3 @sm:gap-4 min-w-0">
                <div className={`${isPerformanceMode ? 'w-8 h-8' : 'w-10 h-10'} bg-emerald-500 rounded-xl flex items-center justify-center shadow-lg shadow-emerald-500/20`}>
                  <Layers className={`text-white ${isPerformanceMode ? 'w-4 h-4' : 'w-6 h-6'}`} />
                </div>
                <div>
                  <h2 className={`${isPerformanceMode ? 'text-sm' : 'text-xl @sm:text-2xl'} font-black uppercase tracking-tighter text-white`}>Drone Unit</h2>
                  <p className="text-[10px] text-emerald-400 uppercase tracking-[0.3em] font-bold">Independent Signal Path</p>
                </div>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <button role="switch" aria-checked={isDroneEnabled} aria-label="Drone" 
                  onClick={() => {
                    const nextState = !isDroneEnabled;
                    setIsDroneEnabled(nextState);
                    if (!nextState) setIsDroneSequencerEnabled(false);
                  }}
                  className={`menu-switch w-11 h-6 shrink-0 rounded-full relative transition-colors ${isDroneEnabled ? 'bg-emerald-500' : 'bg-white/10'}`}
                >
                  <div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${isDroneEnabled ? 'left-6' : 'left-1'}`} />
                </button>
                <button aria-label="Close the drone panel" onClick={() => setShowDroneModule(false)} className="text-white/40 hover:text-white p-2 transition-colors">✕</button>
              </div>
            </div>
            
            <div className={`flex-1 overflow-y-auto pr-2 @sm:pr-4 custom-scrollbar ${isPerformanceMode ? 'space-y-4' : 'space-y-5 @sm:space-y-6'}`}>
              {/* Master Controls */}
              <section className={`bg-white/5 rounded-3xl border border-white/10 ${isPerformanceMode ? 'p-4' : 'p-6'}`}>
                <div className={`flex items-center justify-between ${isPerformanceMode ? 'mb-4' : 'mb-6'}`}>
                  <div className="flex items-center gap-4">
                    <button 
                      onClick={async () => {
                        const nextState = !isDroneEnabled;
                        setIsDroneEnabled(nextState);
                        // When disabling drone, also stop the sequencer
                        if (!nextState) setIsDroneSequencerEnabled(false);
                        if (nextState && !isPlaying) {
                          await initAudio();
                          setIsPlaying(true);
                        }
                      }}
                      className={`${isPerformanceMode ? 'px-4 py-2 text-[10px]' : 'px-8 py-3 text-[11px]'} rounded-full font-black uppercase tracking-widest transition-all flex items-center gap-3 ${isDroneEnabled ? 'bg-emerald-500 text-white shadow-[0_0_20px_rgba(16,185,129,0.5)]' : 'bg-white/10 text-white/40'}`}
                    >
                      {isDroneEnabled ? <Square className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3 fill-current" />}
                      {isDroneEnabled ? 'Stop' : 'Start'}
                    </button>
                  </div>
                </div>

                <div className={`grid gap-4 ${isPerformanceMode ? 'grid-cols-1' : 'grid-cols-2 @sm:gap-6'} mb-6`}>
                  <div className="space-y-3">
                    <div className="flex justify-between text-[10px] uppercase tracking-widest font-black text-white/60">
                      <span>Cutoff</span>
                      <span className="text-emerald-400">{Math.round(droneFilterCutoff)}Hz</span>
                    </div>
                    <input aria-label="Drone filter cutoff in hertz" 
                      type="range" min="20" max="10000" step="10" value={droneFilterCutoff}
                      onChange={(e) => setDroneFilterCutoff(parseInt(e.target.value))}
                      className="w-full accent-emerald-500 h-1.5 bg-white/20 rounded-lg appearance-none cursor-pointer"
                    />
                  </div>
                  <div className="space-y-3">
                    <div className="flex justify-between text-[10px] uppercase tracking-widest font-black text-white/60">
                      <span>Res</span>
                      <span className="text-emerald-400">{Math.round(droneFilterResonance * 10) / 10}</span>
                    </div>
                    <input aria-label="Drone filter resonance" 
                      type="range" min="0.1" max="20" step="0.1" value={droneFilterResonance}
                      onChange={(e) => setDroneFilterResonance(parseFloat(e.target.value))}
                      className="w-full accent-emerald-500 h-1.5 bg-white/20 rounded-lg appearance-none cursor-pointer"
                    />
                  </div>
                </div>

                <div className={`grid gap-4 ${isPerformanceMode ? 'grid-cols-1' : 'grid-cols-2 @sm:gap-6'}`}>
                  <div className="space-y-3">
                    <div className="flex justify-between text-[10px] uppercase tracking-widest font-black text-white/60">
                      <span>Voice Spread</span>
                      <span className="text-emerald-400">{(droneSpread * 100).toFixed(0)}%</span>
                    </div>
                    <input aria-label="Voice spread" 
                      type="range" min="0" max="1" step="0.01" value={droneSpread}
                      onChange={(e) => setDroneSpread(parseFloat(e.target.value))}
                      className="w-full accent-emerald-500 h-1.5 bg-white/20 rounded-lg appearance-none cursor-pointer"
                    />
                  </div>
                  <div className="space-y-3">
                    <div className="flex justify-between text-[10px] uppercase tracking-widest font-black text-white/60">
                      <span>LFO Freq</span>
                      <span className="text-emerald-400">{Math.round(droneLfoFreq * 10) / 10}Hz</span>
                    </div>
                    <input aria-label="LFO frequency in hertz" 
                      type="range" min="0.1" max="20" step="0.1" value={droneLfoFreq}
                      onChange={(e) => setDroneLfoFreq(parseFloat(e.target.value))}
                      className="w-full accent-emerald-500 h-1.5 bg-white/20 rounded-lg appearance-none cursor-pointer"
                    />
                  </div>
                </div>

                <div className={`grid gap-4 ${isPerformanceMode ? 'grid-cols-1 mt-4' : 'grid-cols-2 gap-6 mt-6'}`}>
                  <div className="space-y-3">
                    <div className="flex justify-between text-[10px] uppercase tracking-widest font-black text-white/60">
                      <span>LFO Depth</span>
                      <span className="text-emerald-400">{LFO_RANGES[droneLfoTarget].format(lfoDepth(droneLfoTarget, droneLfoAmount))}</span>
                    </div>
                    <input 
                      type="range" aria-label="LFO depth" min="0" max={LFO_RANGES[droneLfoTarget].max} step={LFO_RANGES[droneLfoTarget].step} value={lfoDepth(droneLfoTarget, droneLfoAmount)}
                      onChange={(e) => setDroneLfoAmount(parseFloat(e.target.value))}
                      className="w-full accent-emerald-500 h-1.5 bg-white/20 rounded-lg appearance-none cursor-pointer"
                    />
                  </div>
                  <div className="space-y-3">
                    <div className="flex justify-between text-[10px] uppercase tracking-widest font-black text-white/60">
                      <span>LFO Target</span>
                      <span className="text-emerald-400 uppercase">{droneLfoTarget}</span>
                    </div>
                    <select aria-label="LFO target" 
                      value={droneLfoTarget}
                      onChange={(e) => setDroneLfoTarget(e.target.value as LfoTarget)}
                      className="w-full bg-white/5 text-[10px] p-2 rounded-xl border border-white/10 text-white outline-none focus:border-emerald-500/50 font-black uppercase tracking-widest"
                    >
                      <option value="cutoff" className="bg-[#0f172a]">Cutoff</option>
                      <option value="pan" className="bg-[#0f172a]">Panning</option>
                      <option value="volume" className="bg-[#0f172a]">Volume</option>
                      <option value="spread" className="bg-[#0f172a]">Spread</option>
                      <option value="resonance" className="bg-[#0f172a]">Resonance</option>
                    </select>
                  </div>
                </div>

                <div className={`grid gap-4 ${isPerformanceMode ? 'grid-cols-1 mt-4' : 'grid-cols-2 gap-6 mt-6'}`}>
                  <div className="space-y-3">
                    <div className="flex justify-between text-[10px] uppercase tracking-widest font-black text-white/60">
                      <span>Drone Saturation</span>
                      <span className="text-emerald-400">{(droneSaturation * 100).toFixed(0)}%</span>
                    </div>
                    <input aria-label="Drone saturation" 
                      type="range" min="0" max="1" step="0.01" value={droneSaturation}
                      onChange={(e) => setDroneSaturation(parseFloat(e.target.value))}
                      className="w-full accent-emerald-500 h-1.5 bg-white/20 rounded-lg appearance-none cursor-pointer"
                    />
                  </div>
                  <div className="space-y-3">
                    <div className="flex justify-between text-[10px] uppercase tracking-widest font-black text-white/60">
                      <span>Reverb Send</span>
                      <span className="text-emerald-400">{(droneReverbSend * 100).toFixed(0)}%</span>
                    </div>
                    <input aria-label="Drone reverb send" 
                      type="range" min="0" max="1" step="0.01" value={droneReverbSend}
                      onChange={(e) => setDroneReverbSend(parseFloat(e.target.value))}
                      className="w-full accent-emerald-500 h-1.5 bg-white/20 rounded-lg appearance-none cursor-pointer"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-6 mt-6">
                  <div className="space-y-3">
                    <div className="flex justify-between text-[10px] uppercase tracking-widest font-black text-white/60">
                      <span>Sub-Harmonic Mix</span>
                      <span className="text-emerald-400">{(droneSubAmount * 100).toFixed(0)}%</span>
                    </div>
                    <input aria-label="Sub-harmonic mix" 
                      type="range" min="0" max="1" step="0.01" value={droneSubAmount}
                      onChange={(e) => setDroneSubAmount(parseFloat(e.target.value))}
                      className="w-full accent-emerald-500 h-1.5 bg-white/20 rounded-lg appearance-none cursor-pointer"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 @sm:grid-cols-2 gap-6 mt-8 pt-8 border-t border-white/5">
                  <div className="space-y-3">
                    <label className="text-[10px] text-white/60 uppercase tracking-widest font-black">Generative Evolution</label>
                    <button aria-label={`Drone evolution: ${isDroneEvolving ? 'Evolving' : 'Static'}`} aria-pressed={isDroneEvolving} 
                      onClick={() => setIsDroneEvolving(!isDroneEvolving)}
                      className={`w-full py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all border ${isDroneEvolving ? 'bg-emerald-500 text-white border-emerald-500 shadow-lg' : 'bg-white/5 text-white/40 border-white/10'}`}
                    >
                      {isDroneEvolving ? 'Evolving' : 'Static'}
                    </button>
                  </div>
                  <div className="space-y-3">
                    <div className="flex justify-between text-[10px] uppercase tracking-widest font-black text-white/60">
                      <span>Evol. Rate</span>
                      <span className="text-emerald-400">{Math.round(droneEvolutionAmount * 100)}%</span>
                    </div>
                    <input aria-label="Drone evolution rate" 
                      type="range" min="0" max="1" step="0.01" value={droneEvolutionAmount}
                      onChange={(e) => setDroneEvolutionAmount(parseFloat(e.target.value))}
                      className="w-full accent-emerald-500 h-1.5 bg-white/20 rounded-lg appearance-none cursor-pointer"
                    />
                  </div>
                </div>
              </section>

              {/* Drone Presets */}
              <section className="space-y-4">
                <label className="text-[11px] text-white/40 uppercase tracking-[0.3em] block font-black">Presets</label>
                <div className="grid grid-cols-2 gap-2">
                  {DRONES.map((preset, idx) => (
                    <button aria-pressed={activeDronePreset === idx}
                      key={idx}
                      onClick={() => applyDronePreset(idx)}
                      className={`group relative p-3 rounded-2xl border transition-all text-left flex flex-col justify-center ${
                        activeDronePreset === idx
                          ? 'bg-emerald-500/20 border-white ring-2 ring-white/50 shadow-[0_0_15px_rgba(255,255,255,0.2)] scale-[1.02] z-10'
                          : 'bg-white/5 border-white/10 hover:bg-white/10 hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className={`text-[11px] font-black uppercase tracking-widest ${activeDronePreset === idx ? 'text-white' : 'text-white/60 group-hover:text-emerald-400'}`}>
                          {preset.name}
                        </span>
                        {activeDronePreset === idx && (
                          <motion.div
                            layoutId="drone-preset-selection-dot"
                            className="absolute -top-1 -right-1 w-2 h-2 bg-white rounded-full shadow-[0_0_8px_white] z-20"
                          />
                        )}
                        {activeDronePreset === idx && <Zap className="w-3 h-3 text-white animate-pulse" />}
                      </div>
                      <p className={`text-[10px] leading-snug transition-colors ${activeDronePreset === idx ? 'text-white/60' : 'text-white/30 group-hover:text-white/50'}`}>
                        {preset.description}
                      </p>
                    </button>
                  ))}
                </div>
              </section>

              <RackSectionPanel waves={droneVoices.map(v => v.type)} dials={droneRack} setDials={setDroneRack} compact={isPerformanceMode}
                setWave={wave => setDroneVoices(prev => prev.map(v => ({ ...v, type: wave })))} of="Drone" />

              {/* Drone Voices */}
              <section>
                <label className="text-[11px] text-white/40 uppercase tracking-[0.3em] block mb-6 font-black">Drone Oscillators</label>
                <div className="grid grid-cols-1 gap-4">
                  {droneVoices.map((voice, idx) => (
                    <div key={idx} className={`bg-white/5 rounded-2xl border border-white/10 flex ${isPerformanceMode ? 'flex-col items-stretch gap-3 p-4' : 'items-center gap-4 @sm:gap-6 p-5'}`}>
                      <div className="w-8 h-8 rounded-lg bg-emerald-500/20 flex items-center justify-center text-[10px] font-black text-emerald-400 border border-emerald-500/30">
                        {idx + 1}
                      </div>
                      <div className="flex-1 min-w-0 space-y-4">
                        <div className={`grid gap-4 ${isPerformanceMode ? 'grid-cols-2' : 'grid-cols-2 @sm:grid-cols-3'}`}>
                          <div className="space-y-2">
                            <span className="text-[10px] uppercase tracking-widest font-black text-white/30">Wave</span>
                            <select aria-label={`Voice ${idx + 1} wave`} 
                              value={voice.type}
                              onChange={(e) => {
                                const newVoices = [...droneVoices];
                                newVoices[idx].type = e.target.value as VoiceWave;
                                setDroneVoices(newVoices);
                              }}
                              className="w-full bg-black/40 text-[12px] px-2 py-1 rounded border border-white/10 text-white"
                            >
                              <option value="sine">Sine</option>
                              <option value="triangle">Triangle</option>
                              <option value="square">Square</option>
                              <option value="sawtooth">Sawtooth</option>
                              <RackWaves />
                            </select>
                          </div>
                          <div className="space-y-2">
                            <span className="text-[10px] uppercase tracking-widest font-black text-white/30">Freq</span>
                            <input aria-label={`Voice ${idx + 1} frequency in hertz`} 
                              type="number" value={voice.freq}
                              onChange={(e) => {
                                const newVoices = [...droneVoices];
                                newVoices[idx].freq = parseFloat(e.target.value);
                                setDroneVoices(newVoices);
                              }}
                              className="w-full bg-black/40 text-[12px] px-2 py-1 rounded border border-white/10 text-white"
                            />
                          </div>
                          <div className={`space-y-2 ${isPerformanceMode ? 'col-span-2' : 'col-span-2 @sm:col-span-1'}`}>
                            <span className="text-[10px] uppercase tracking-widest font-black text-white/30">Detune</span>
                            <input aria-label={`Voice ${idx + 1} detune in cents`} 
                              type="range" min="-50" max="50" value={voice.detune}
                              onChange={(e) => {
                                const newVoices = [...droneVoices];
                                newVoices[idx].detune = parseFloat(e.target.value);
                                setDroneVoices(newVoices);
                              }}
                              className="w-full accent-emerald-500"
                            />
                          </div>
                        </div>
                        
                        <div className={`grid gap-x-6 gap-y-3 pt-2 border-t border-white/5 ${isPerformanceMode ? 'grid-cols-1' : 'grid-cols-2'}`}>
                          {['attack', 'decay', 'sustain', 'release'].map((param) => (
                            <div key={param} className="space-y-1">
                              <div className="flex justify-between text-[10px] uppercase tracking-widest font-black text-white/50">
                                <span>{param}</span>
                                <span>{Math.round(voice.adsr[param as keyof typeof voice.adsr] * 10) / 10}</span>
                              </div>
                              <input aria-label={`Voice ${idx + 1} ${param}`} 
                                type="range" 
                                min={param === 'sustain' ? 0 : 0.01} 
                                max={param === 'sustain' ? 1 : 10} 
                                step="0.01" 
                                value={voice.adsr[param as keyof typeof voice.adsr]}
                                onChange={(e) => {
                                  const newVoices = [...droneVoices];
                                  (newVoices[idx].adsr as any)[param] = parseFloat(e.target.value);
                                  setDroneVoices(newVoices);
                                }}
                                className="w-full accent-emerald-500/50"
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Drone Effects Chain */}
              <section className="border-t border-white/10 pt-10">
                <label className="text-[11px] text-white/40 uppercase tracking-[0.3em] block mb-4 font-black">Drone Effects Chain</label>

                <div className="grid grid-cols-1 gap-8">
                  {/* Character Module */}
                  <div className="bg-white/5 p-6 rounded-3xl border border-white/10 space-y-6">
                    <div className="flex items-center gap-3 mb-2">
                      <div className="w-8 h-8 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-600">
                        <Zap size={16} strokeWidth={3} />
                      </div>
                      <div>
                        <h3 className="text-[11px] font-black uppercase tracking-widest text-white leading-none mb-1">Character</h3>
                        <p className="text-[10px] text-white/40 uppercase tracking-tighter font-bold leading-none">Drive & Saturation</p>
                      </div>
                    </div>

                    <div role="group" aria-label="Character effect" className="grid grid-cols-3 gap-2">
                      {CHARACTER_EFFECTS.map((eff) => (
                        <button aria-pressed={droneCharacterEffect === eff.id}
                          key={eff.id}
                          onClick={() => { pickEffect(droneCharacterEffect, eff.id, setDroneCharacterEffect, setDroneCharacterParams); trackEffectChange('drone', 'character', eff.id); }}
                          className={`px-2 py-3 rounded-xl text-[10px] font-black uppercase tracking-tighter transition-all border ${
                            droneCharacterEffect === eff.id
                              ? 'bg-emerald-500 text-white border-emerald-500 shadow-lg'
                              : 'bg-white/5 text-white/40 border-transparent hover:border-white/10'
                          }`}
                        >
                          {eff.name}
                        </button>
                      ))}
                    </div>

                    {droneCharacterEffect !== 'none' && (EFFECT_PARAMS[droneCharacterEffect] || []).map(paramDef => (
                      <div key={paramDef.id} className="space-y-2">
                        <div className="flex justify-between items-baseline">
                          <span className="text-[10px] text-white/40 uppercase font-black tracking-widest">{paramDef.label}</span>
                          <span className="font-mono text-[10px] font-black text-white">{Math.round((droneCharacterParams[paramDef.id] ?? paramDef.default) * 100)}%</span>
                        </div>
                        <input aria-label={`Character: ${paramDef.label}`}
                          type="range" min={paramDef.min ?? 0} max={paramDef.max ?? 1} step={paramDef.step ?? 0.01}
                          value={droneCharacterParams[paramDef.id] ?? paramDef.default}
                          onChange={(e) => setDroneCharacterParams(prev => ({ ...prev, [paramDef.id]: parseFloat(e.target.value) }))}
                          className="w-full accent-emerald-500 h-1 bg-white/10 rounded-lg appearance-none cursor-pointer"
                        />
                      </div>
                    ))}
                  </div>

                  {/* Movement Module */}
                  <div className="bg-white/5 p-6 rounded-3xl border border-white/10 space-y-6">
                    <div className="flex items-center gap-3 mb-2">
                      <div className="w-8 h-8 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-600">
                        <Wind size={16} strokeWidth={3} />
                      </div>
                      <div>
                        <h3 className="text-[11px] font-black uppercase tracking-widest text-white leading-none mb-1">Movement</h3>
                        <p className="text-[10px] text-white/40 uppercase tracking-tighter font-bold leading-none">Modulation & Warp</p>
                      </div>
                    </div>

                    <div role="group" aria-label="Movement effect" className="grid grid-cols-3 gap-2">
                      {MOVEMENT_EFFECTS.map((eff) => (
                        <button aria-pressed={droneMovementEffect === eff.id}
                          key={eff.id}
                          onClick={() => { pickEffect(droneMovementEffect, eff.id, setDroneMovementEffect, setDroneMovementParams); trackEffectChange('drone', 'movement', eff.id); }}
                          className={`px-2 py-3 rounded-xl text-[10px] font-black uppercase tracking-tighter transition-all border ${
                            droneMovementEffect === eff.id
                              ? 'bg-emerald-500 text-white border-emerald-500 shadow-lg'
                              : 'bg-white/5 text-white/40 border-transparent hover:border-white/10'
                          }`}
                        >
                          {eff.name}
                        </button>
                      ))}
                    </div>

                    {droneMovementEffect !== 'none' && (EFFECT_PARAMS[droneMovementEffect] || []).map(paramDef => (
                      <div key={paramDef.id} className="space-y-2">
                        <div className="flex justify-between items-baseline">
                          <span className="text-[10px] text-white/40 uppercase font-black tracking-widest">{paramDef.label}</span>
                          <span className="font-mono text-[10px] font-black text-white">{Math.round((droneMovementParams[paramDef.id] ?? paramDef.default) * 100)}%</span>
                        </div>
                        <input aria-label={`Movement: ${paramDef.label}`}
                          type="range" min={paramDef.min ?? 0} max={paramDef.max ?? 1} step={paramDef.step ?? 0.01}
                          value={droneMovementParams[paramDef.id] ?? paramDef.default}
                          onChange={(e) => setDroneMovementParams(prev => ({ ...prev, [paramDef.id]: parseFloat(e.target.value) }))}
                          className="w-full accent-emerald-500 h-1 bg-white/10 rounded-lg appearance-none cursor-pointer"
                        />
                      </div>
                    ))}
                  </div>

                  {/* Diffusion Module */}
                  <div className="bg-white/5 p-6 rounded-3xl border border-white/10 space-y-6">
                    <div className="flex items-center gap-3 mb-2">
                      <div className="w-8 h-8 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-600">
                        <Cloud size={16} strokeWidth={3} />
                      </div>
                      <div>
                        <h3 className="text-[11px] font-black uppercase tracking-widest text-white leading-none mb-1">Diffusion</h3>
                        <p className="text-[10px] text-white/40 uppercase tracking-tighter font-bold leading-none">Time & Space</p>
                      </div>
                    </div>

                    <div role="group" aria-label="Diffusion effect" className="grid grid-cols-3 gap-2">
                      {DIFFUSION_EFFECTS.map((eff) => (
                        <button aria-pressed={droneDiffusionEffect === eff.id}
                          key={eff.id}
                          onClick={() => { pickEffect(droneDiffusionEffect, eff.id, setDroneDiffusionEffect, setDroneDiffusionParams); trackEffectChange('drone', 'diffusion', eff.id); }}
                          className={`px-2 py-3 rounded-xl text-[10px] font-black uppercase tracking-tighter transition-all border ${
                            droneDiffusionEffect === eff.id
                              ? 'bg-emerald-500 text-white border-emerald-500 shadow-lg'
                              : 'bg-white/5 text-white/40 border-transparent hover:border-white/10'
                          }`}
                        >
                          {eff.name}
                        </button>
                      ))}
                    </div>

                    {droneDiffusionEffect !== 'none' && (EFFECT_PARAMS[droneDiffusionEffect] || []).map(paramDef => (
                      <div key={paramDef.id} className="space-y-2">
                        <div className="flex justify-between items-baseline">
                          <span className="text-[10px] text-white/40 uppercase font-black tracking-widest">{paramDef.label}</span>
                          <span className="font-mono text-[10px] font-black text-white">{Math.round((droneDiffusionParams[paramDef.id] ?? paramDef.default) * 100)}%</span>
                        </div>
                        <input aria-label={`Diffusion: ${paramDef.label}`}
                          type="range" min={paramDef.min ?? 0} max={paramDef.max ?? 1} step={paramDef.step ?? 0.01}
                          value={droneDiffusionParams[paramDef.id] ?? paramDef.default}
                          onChange={(e) => setDroneDiffusionParams(prev => ({ ...prev, [paramDef.id]: parseFloat(e.target.value) }))}
                          className="w-full accent-emerald-500 h-1 bg-white/10 rounded-lg appearance-none cursor-pointer"
                        />
                      </div>
                    ))}
                  </div>

                  {/* Texture Module */}
                  <div className="bg-white/5 p-6 rounded-3xl border border-white/10 space-y-6">
                    <div className="flex items-center gap-3 mb-2">
                      <div className="w-8 h-8 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-600">
                        <Waves size={16} strokeWidth={3} />
                      </div>
                      <div>
                        <h3 className="text-[11px] font-black uppercase tracking-widest text-white leading-none mb-1">Texture</h3>
                        <p className="text-[10px] text-white/40 uppercase tracking-tighter font-bold leading-none">Grit & Noise</p>
                      </div>
                    </div>

                    <div role="group" aria-label="Texture effect" className="grid grid-cols-3 gap-2">
                      {TEXTURE_EFFECTS.map((eff) => (
                        <button aria-pressed={droneTextureEffect === eff.id}
                          key={eff.id}
                          onClick={() => { pickEffect(droneTextureEffect, eff.id, setDroneTextureEffect, setDroneTextureParams); trackEffectChange('drone', 'texture', eff.id); }}
                          className={`px-2 py-3 rounded-xl text-[10px] font-black uppercase tracking-tighter transition-all border ${
                            droneTextureEffect === eff.id
                              ? 'bg-emerald-500 text-white border-emerald-500 shadow-lg'
                              : 'bg-white/5 text-white/40 border-transparent hover:border-white/10'
                          }`}
                        >
                          {eff.name}
                        </button>
                      ))}
                    </div>

                    {droneTextureEffect !== 'none' && (EFFECT_PARAMS[droneTextureEffect] || []).map(paramDef => (
                      <div key={paramDef.id} className="space-y-2">
                        <div className="flex justify-between items-baseline">
                          <span className="text-[10px] text-white/40 uppercase font-black tracking-widest">{paramDef.label}</span>
                          <span className="font-mono text-[10px] font-black text-white">{Math.round((droneTextureParams[paramDef.id] ?? paramDef.default) * 100)}%</span>
                        </div>
                        <input aria-label={`Texture: ${paramDef.label}`}
                          type="range" min={paramDef.min ?? 0} max={paramDef.max ?? 1} step={paramDef.step ?? 0.01}
                          value={droneTextureParams[paramDef.id] ?? paramDef.default}
                          onChange={(e) => setDroneTextureParams(prev => ({ ...prev, [paramDef.id]: parseFloat(e.target.value) }))}
                          className="w-full accent-emerald-500 h-1 bg-white/10 rounded-lg appearance-none cursor-pointer"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showSequencerModule && (
          <motion.div role="dialog" aria-label="Poly sequencer" tabIndex={-1} 
            initial={{ opacity: 0, x: 400 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 400 }}
            className={`menu-panel fixed top-0 right-0 bottom-0 sm:top-[calc(var(--header-h,0px)+8px)] sm:right-4 sm:bottom-4 w-full sm:w-[480px] lg:w-[500px] max-w-full bg-[#0f172a] sm:squircle p-4 sm:p-5 z-50 shadow-2xl flex flex-col border-l sm:border border-white/10 text-white ${isPerformanceMode ? 'sm:w-[260px] lg:w-[260px] !p-4' : ''}`}
            style={getPerfOffset(3)}
          >
            <PanelKeys onClose={() => setShowSequencerModule(false)} />
            <div className={`flex justify-between items-center gap-2 ${isPerformanceMode ? 'mb-3' : 'mb-4 @sm:mb-5'}`}>
              <div className="flex items-center gap-3 @sm:gap-4 min-w-0">
                <div className={`${isPerformanceMode ? 'w-8 h-8' : 'w-10 h-10'} bg-emerald-500 rounded-xl flex items-center justify-center shadow-lg shadow-emerald-500/20`}>
                  <Zap className={`text-white ${isPerformanceMode ? 'w-4 h-4' : 'w-6 h-6'}`} />
                </div>
                <div>
                  <h2 className={`${isPerformanceMode ? 'text-sm' : 'text-xl @sm:text-2xl'} font-black uppercase tracking-tighter text-white`}>Poly Sequencer</h2>
                  <p className="text-[10px] text-emerald-400 uppercase tracking-[0.3em] font-bold">Rhythmic Engine</p>
                </div>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <button role="switch" aria-checked={isDroneSequencerEnabled} aria-label="Sequencer" 
                  onClick={() => setIsDroneSequencerEnabled(!isDroneSequencerEnabled)}
                  className={`menu-switch w-11 h-6 shrink-0 rounded-full relative transition-colors ${isDroneSequencerEnabled ? 'bg-emerald-500' : 'bg-white/10'}`}
                >
                  <div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${isDroneSequencerEnabled ? 'left-6' : 'left-1'}`} />
                </button>
                <button aria-label="Close the sequencer panel" onClick={() => setShowSequencerModule(false)} className="text-white/40 hover:text-white p-2 transition-colors">✕</button>
              </div>
            </div>
            
            <div className={`flex-1 overflow-y-auto pr-2 @sm:pr-4 custom-scrollbar ${isPerformanceMode ? 'space-y-4' : 'space-y-5 @sm:space-y-6'}`}>
              <section className={`bg-white/5 rounded-3xl border border-white/10 ${isPerformanceMode ? 'p-4' : 'p-6'}`}>
                <div className="flex items-center justify-between gap-4">
                  <button 
                    onClick={async () => {
                      const nextState = !isDroneSequencerEnabled;
                      setIsDroneSequencerEnabled(nextState);
                      if (nextState && !isPlaying) {
                        await initAudio();
                        setIsPlaying(true);
                      }
                    }}
                    className={`flex-1 ${isPerformanceMode ? 'py-2 text-[10px]' : 'py-3 text-[11px]'} rounded-full font-black uppercase tracking-widest transition-all flex items-center justify-center gap-3 ${isDroneSequencerEnabled ? 'bg-emerald-500 text-white shadow-[0_0_20px_rgba(16,185,129,0.5)]' : 'bg-white/10 text-white/40'}`}
                  >
                    {isDroneSequencerEnabled ? <Square className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3 fill-current" />}
                    {isDroneSequencerEnabled ? 'Stop' : 'Start'}
                  </button>
                  <button aria-label={`Sync to the global tempo: ${droneSequencerSyncToGlobal ? 'Synced' : 'Free'}`} aria-pressed={droneSequencerSyncToGlobal} 
                    onClick={() => setDroneSequencerSyncToGlobal(!droneSequencerSyncToGlobal)}
                    className={`${isPerformanceMode ? 'px-3 py-2 text-[10px]' : 'px-6 py-3 text-[10px]'} rounded-full font-black uppercase tracking-widest transition-all border ${droneSequencerSyncToGlobal ? 'bg-emerald-500 text-white border-emerald-500 shadow-lg' : 'bg-white/5 text-white/40 border-white/10'}`}
                  >
                    {droneSequencerSyncToGlobal ? 'Synced' : 'Free'}
                  </button>
                </div>
              </section>

              {/* Sequencer Presets */}
              <section className={`border-t border-white/10 ${isPerformanceMode ? 'pt-6' : 'pt-10'}`}>
                <label className={`text-[11px] text-white/40 uppercase tracking-[0.3em] block font-black ${isPerformanceMode ? 'mb-4' : 'mb-6'}`}>Presets</label>
                <div className={`grid gap-4 ${isPerformanceMode ? 'grid-cols-1' : 'grid-cols-2'}`}>
                  {SEQUENCES.map((preset, idx) => (
                    <button aria-pressed={activeSequencerPreset === idx}
                      key={preset.name}
                      onClick={() => applySequencerPreset(idx)}
                      className={`flex flex-col items-start rounded-2xl border transition-all text-left group relative overflow-hidden ${isPerformanceMode ? 'p-3' : 'p-4'} ${
                        activeSequencerPreset === idx 
                          ? 'bg-emerald-500/20 border-emerald-500/50 shadow-[0_0_20px_rgba(16,185,129,0.2)]' 
                          : 'bg-white/5 border-white/10 hover:bg-white/10'
                      }`}
                    >
                      {activeSequencerPreset === idx && (
                        <motion.div 
                          layoutId="active-preset-glow"
                          className="absolute inset-0 bg-gradient-to-br from-emerald-500/10 to-transparent"
                        />
                      )}
                      <div className="flex items-center gap-2 mb-1 relative z-10">
                        <span className={`text-[11px] font-black uppercase tracking-widest ${activeSequencerPreset === idx ? 'text-emerald-400' : 'text-white/60 group-hover:text-emerald-400'}`}>
                          {preset.name}
                        </span>
                        {activeSequencerPreset === idx && <Zap className="w-3 h-3 text-emerald-400 animate-pulse" />}
                      </div>
                      <p className="text-[10px] text-white/30 uppercase tracking-widest font-bold relative z-10">{preset.description}</p>
                    </button>
                  ))}
                </div>
              </section>

              <RackSectionPanel waves={droneSequencerVoices.map(v => v.type)} dials={seqRack} setDials={setSeqRack} compact={isPerformanceMode}
                setWave={wave => setDroneSequencerVoices(prev => prev.map(v => ({ ...v, type: wave })))} of="Sequencer" />

              {/* Generative Mode */}
              <section className={`border-t border-white/10 ${isPerformanceMode ? 'pt-6' : 'pt-10'}`}>
                <div className={`flex items-center justify-between ${isPerformanceMode ? 'mb-4' : 'mb-6'}`}>
                  <div className="flex items-center gap-4">
                    <button aria-label={`Generative mode: ${isSequencerGenerative ? 'Gen ON' : 'Gen OFF'}`} aria-pressed={isSequencerGenerative} 
                      onClick={() => setIsSequencerGenerative(!isSequencerGenerative)}
                      className={`${isPerformanceMode ? 'px-3 py-1.5 text-[10px]' : 'px-6 py-2 text-[10px]'} rounded-full font-black uppercase tracking-widest transition-all ${isSequencerGenerative ? 'bg-emerald-500 text-white shadow-[0_0_15px_rgba(16,185,129,0.5)]' : 'bg-white/10 text-white/40'}`}
                    >
                      Gen {isSequencerGenerative ? 'ON' : 'OFF'}
                    </button>
                  </div>
                  <div className={`flex flex-col items-end gap-1 flex-1 ${isPerformanceMode ? 'ml-4' : 'ml-8'}`}>
                    <div className="flex justify-between w-full text-[10px] text-white/40 uppercase tracking-widest font-black">
                      <span>Evolution</span>
                      <span className="text-emerald-400">{(sequencerMutationRate * 100).toFixed(0)}%</span>
                    </div>
                    <input aria-label="Sequencer evolution" 
                      type="range" min="0" max="0.2" step="0.01" value={sequencerMutationRate}
                      onChange={(e) => setSequencerMutationRate(parseFloat(e.target.value))}
                      className="w-full h-1 bg-white/5 rounded-full appearance-none cursor-pointer accent-emerald-500"
                    />
                  </div>
                </div>
                <p className="text-[10px] text-white/20 uppercase tracking-widest font-black text-center">Melodies mutate over time</p>
              </section>

              {/* Sequencer Section */}
              <section className={`border-t border-white/10 ${isPerformanceMode ? 'pt-6' : 'pt-10'}`}>
                <div className={`flex flex-col justify-between gap-6 ${isPerformanceMode ? 'mb-3' : 'mb-4 @sm:mb-5'}`}>
                  <label className="text-[11px] text-white/40 uppercase tracking-[0.3em] font-black">Sequencer</label>
                  <div className={`flex flex-wrap items-center ${isPerformanceMode ? 'gap-2' : 'gap-4 @sm:gap-6'}`}>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-white/40 uppercase tracking-widest font-black">BPM</span>
                      <input aria-label="Sequencer BPM" 
                        type="number" value={droneSequencerBpm}
                        onChange={(e) => setDroneSequencerBpm(parseInt(e.target.value))}
                        className="w-14 bg-black/40 text-[12px] p-1 rounded border border-white/10 text-white text-center"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-white/40 uppercase tracking-widest font-black">Swing</span>
                      <input aria-label="Swing" 
                        type="range" min="0" max="0.5" step="0.01" value={droneSequencerSwing}
                        onChange={(e) => setDroneSequencerSwing(parseFloat(e.target.value))}
                        className={`${isPerformanceMode ? 'w-24' : 'w-28 @sm:w-32'} accent-emerald-500`}
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <button aria-label="Rand: a new random pattern" 
                        onClick={() => {
                          const newVoices = droneSequencerVoices.map(v => ({
                            ...v,
                            steps: v.steps.map(() => Math.random() > 0.7),
                            probability: v.probability.map(() => Math.random() * 0.5 + 0.5),
                            pitch: v.pitch.map(() => {
                              const scale = SCALES[scaleName];
                              const octave = Math.floor(Math.random() * 3) + 2; // Octave 2-4
                              const noteInScale = scale[Math.floor(Math.random() * scale.length)];
                              return rootNoteIndex + noteInScale + (octave * 12);
                            })
                          }));
                          setDroneSequencerVoices(newVoices);
                        }}
                        className={`${isPerformanceMode ? 'px-2 py-1 text-[10px]' : 'px-3 py-1.5 text-[10px]'} bg-emerald-500/20 hover:bg-emerald-500/40 text-emerald-400 rounded-full font-black uppercase tracking-widest border border-emerald-500/30 transition-all`}
                      >
                        Rand
                      </button>
                      <button aria-pressed={droneSequencerLinkToMatrix} 
                        onClick={() => setDroneSequencerLinkToMatrix(!droneSequencerLinkToMatrix)}
                        className={`flex items-center gap-2 ${isPerformanceMode ? 'px-2 py-1 text-[10px]' : 'px-4 py-1.5 text-[10px]'} rounded-full font-black uppercase tracking-widest transition-all ${droneSequencerLinkToMatrix ? 'bg-emerald-500 text-white' : 'bg-white/5 text-white/30 border border-white/10'}`}
                      >
                        <Zap className="w-3 h-3" />
                        {isPerformanceMode ? 'Link' : 'Link to Optical'}
                      </button>
                    </div>
                  </div>
                                <div className={isPerformanceMode ? 'space-y-3' : 'space-y-5'}>
                  {droneSequencerVoices.map((v, vIdx) => (
                    <div key={vIdx} className={isPerformanceMode ? 'space-y-2' : 'space-y-4'}>
                      <div className={`seq-row flex ${isPerformanceMode ? 'flex-col items-start gap-1' : 'flex-col items-start gap-1 @sm:flex-row @sm:items-center @sm:gap-4'} min-w-0`}>
                        <div className={`flex-shrink-0 relative ${isPerformanceMode ? '' : '@sm:w-24'}`}>
                          <button aria-pressed={selectedDroneSequencerVoice === vIdx} 
                            onClick={() => setSelectedDroneSequencerVoice(vIdx)}
                            className={`text-[10px] font-black uppercase tracking-widest transition-all ${selectedDroneSequencerVoice === vIdx ? 'text-emerald-400' : 'text-white/40 hover:text-white/60'}`}
                          >
                            {v.name}
                          </button>
                          {selectedDroneSequencerVoice === vIdx && (
                            <motion.div 
                              layoutId="poly-seq-voice-dot"
                              className="absolute -left-3 top-1/2 -translate-y-1/2 w-1 h-1 bg-emerald-400 rounded-full shadow-[0_0_5px_rgba(52,211,153,0.5)]"
                            />
                          )}
                        </div>
                        <div className={`seq-grid w-full grid grid-cols-8 gap-1 @sm:gap-2 min-w-0 py-1 @sm:py-3`}>
                          {v.steps.map((active, sIdx) => (
                            <button aria-label={`${v.name} step ${sIdx + 1}`} aria-pressed={active} onClick={pressByKey}
                              key={sIdx}
                              onMouseDown={(e) => {
                                const isCurrentlySelected = selectedDroneSequencerVoice === vIdx && selectedDroneSequencerStep === sIdx;
                                
                                if (e.shiftKey) {
                                  setDroneSequencerVoices(prev => prev.map((voice, i) => 
                                    i === vIdx ? { ...voice, steps: voice.steps.map((s, si) => si === sIdx ? !s : s) } : voice
                                  ));
                                  if (!active) playStep(vIdx, sIdx);
                                } else {
                                  if (!active) {
                                    // If inactive, activate and select
                                    setDroneSequencerVoices(prev => prev.map((voice, i) => 
                                      i === vIdx ? { ...voice, steps: voice.steps.map((s, si) => si === sIdx ? !s : s) } : voice
                                    ));
                                    setSelectedDroneSequencerVoice(vIdx);
                                    setSelectedDroneSequencerStep(sIdx);
                                    playStep(vIdx, sIdx);
                                  } else {
                                    if (isCurrentlySelected) {
                                      // If already active and selected, deactivate
                                      setDroneSequencerVoices(prev => prev.map((voice, i) => 
                                        i === vIdx ? { ...voice, steps: voice.steps.map((s, si) => si === sIdx ? !s : s) } : voice
                                      ));
                                    } else {
                                      // If active but not selected, just select
                                      setSelectedDroneSequencerVoice(vIdx);
                                      setSelectedDroneSequencerStep(sIdx);
                                      playStep(vIdx, sIdx);
                                    }
                                  }
                                }
                              }}
                              className={`seq-step w-full aspect-square rounded-md transition-all border relative ${
                                active 
                                  ? 'bg-emerald-500 border-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.4)]' 
                                  : 'bg-white/5 border-white/5 hover:bg-white/10'
                              } ${currentDroneStep === sIdx ? 'ring-2 ring-white/40' : ''} ${selectedDroneSequencerVoice === vIdx && selectedDroneSequencerStep === sIdx ? 'border-white ring-2 ring-white/50 scale-110 z-10 shadow-[0_0_15px_rgba(255,255,255,0.3)]' : ''}`}
                            >
                              {selectedDroneSequencerVoice === vIdx && selectedDroneSequencerStep === sIdx && (
                                <motion.div 
                                  layoutId="selection-dot"
                                  className="absolute -top-1 left-1/2 -translate-x-1/2 w-1.5 h-1.5 bg-white rounded-full shadow-[0_0_8px_white]"
                                />
                              )}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 gap-8">
                  {/* Step Editor */}
                  <div className="bg-white/5 p-4 @sm:p-5 rounded-3xl border border-white/10">
                    <div className="flex flex-col gap-6">
                      <div className="flex items-center justify-between border-b border-white/5 pb-4">
                        <div className="flex flex-col gap-1">
                          <span className="text-[10px] text-white/40 uppercase tracking-widest font-black">Step Editor</span>
                          <span className="text-[12px] text-emerald-400 font-black uppercase tracking-widest">
                            {droneSequencerVoices[selectedDroneSequencerVoice].name} - Step {selectedDroneSequencerStep + 1}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button 
                            onClick={() => playStep(selectedDroneSequencerVoice, selectedDroneSequencerStep)}
                            className="p-2 bg-white/10 hover:bg-white/20 rounded-full text-white transition-all"
                            title="Preview Step"
                          >
                            <Play className="w-4 h-4 fill-current" />
                          </button>
                          <button aria-pressed={droneSequencerVoices[selectedDroneSequencerVoice].steps[selectedDroneSequencerStep]} 
                            onClick={() => {
                              const wasActive = droneSequencerVoices[selectedDroneSequencerVoice].steps[selectedDroneSequencerStep];
                              setDroneSequencerVoices(prev => prev.map((voice, i) => 
                                i === selectedDroneSequencerVoice ? { ...voice, steps: voice.steps.map((s, si) => si === selectedDroneSequencerStep ? !s : s) } : voice
                              ));
                              if (!wasActive) playStep(selectedDroneSequencerVoice, selectedDroneSequencerStep);
                            }}
                            className={`px-6 py-2 rounded-full text-[10px] font-black uppercase tracking-widest transition-all ${droneSequencerVoices[selectedDroneSequencerVoice].steps[selectedDroneSequencerStep] ? 'bg-emerald-500 text-white shadow-[0_0_15px_rgba(16,185,129,0.3)]' : 'bg-white/10 text-white/40'}`}
                          >
                            {droneSequencerVoices[selectedDroneSequencerVoice].steps[selectedDroneSequencerStep] ? 'Step Active' : 'Step Inactive'}
                          </button>
                        </div>
                      </div>

                      {/* Settings Stack */}
                      <div className="space-y-5">
                        <div className="space-y-4">
                          <div className="flex justify-between items-center text-[10px] uppercase tracking-widest font-black text-white/40">
                            <div className="flex items-center gap-2">
                              <Music className="w-3 h-3" />
                              <span>Pitch</span>
                            </div>
                            <span className="text-emerald-400 bg-emerald-500/10 px-3 py-1 rounded text-xs">{NOTES[droneSequencerVoices[selectedDroneSequencerVoice].pitch[selectedDroneSequencerStep] % 12]}{Math.floor(droneSequencerVoices[selectedDroneSequencerVoice].pitch[selectedDroneSequencerStep] / 12) - 1}</span>
                          </div>
                          <input aria-label="Step pitch, MIDI note" 
                            type="range" min="24" max="96" step="1" 
                            value={droneSequencerVoices[selectedDroneSequencerVoice].pitch[selectedDroneSequencerStep]}
                            onChange={(e) => {
                              const val = parseInt(e.target.value);
                              setDroneSequencerVoices(prev => prev.map((voice, i) => 
                                i === selectedDroneSequencerVoice ? { ...voice, pitch: voice.pitch.map((p, si) => si === selectedDroneSequencerStep ? val : p) } : voice
                              ));
                            }}
                            className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                          />
                        </div>

                        <div className="space-y-4">
                          <div className="flex justify-between items-center text-[10px] uppercase tracking-widest font-black text-white/40">
                            <div className="flex items-center gap-2">
                              <Zap className="w-3 h-3" />
                              <span>Velocity</span>
                            </div>
                            <span className="text-emerald-400 bg-emerald-500/10 px-3 py-1 rounded text-xs">{Math.round(droneSequencerVoices[selectedDroneSequencerVoice].volume[selectedDroneSequencerStep] * 100)}%</span>
                          </div>
                          <input aria-label="Step velocity" 
                            type="range" min="0" max="1" step="0.01" 
                            value={droneSequencerVoices[selectedDroneSequencerVoice].volume[selectedDroneSequencerStep]}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value);
                              setDroneSequencerVoices(prev => prev.map((voice, i) => 
                                i === selectedDroneSequencerVoice ? { ...voice, volume: voice.volume.map((v, si) => si === selectedDroneSequencerStep ? val : v) } : voice
                              ));
                            }}
                            className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                          />
                        </div>

                        <div className="space-y-4">
                          <div className="flex justify-between items-center text-[10px] uppercase tracking-widest font-black text-white/40">
                            <div className="flex items-center gap-2">
                              <Target className="w-3 h-3" />
                              <span>Probability</span>
                            </div>
                            <span className="text-emerald-400 bg-emerald-500/10 px-3 py-1 rounded text-xs">{Math.round(droneSequencerVoices[selectedDroneSequencerVoice].probability[selectedDroneSequencerStep] * 100)}%</span>
                          </div>
                          <input aria-label="Step probability" 
                            type="range" min="0" max="1" step="0.01" 
                            value={droneSequencerVoices[selectedDroneSequencerVoice].probability[selectedDroneSequencerStep]}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value);
                              setDroneSequencerVoices(prev => prev.map((voice, i) => 
                                i === selectedDroneSequencerVoice ? { ...voice, probability: voice.probability.map((p, si) => si === selectedDroneSequencerStep ? val : p) } : voice
                              ));
                            }}
                            className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                          />
                        </div>

                        <div className="space-y-4">
                          <div className="flex justify-between items-center text-[10px] uppercase tracking-widest font-black text-white/40">
                            <div className="flex items-center gap-2">
                              <Clock className="w-3 h-3" />
                              <span>Duration</span>
                            </div>
                            <span className="text-emerald-400 bg-emerald-500/10 px-3 py-1 rounded text-xs">{Math.round(droneSequencerVoices[selectedDroneSequencerVoice].duration[selectedDroneSequencerStep] * 100)}%</span>
                          </div>
                          <input aria-label="Step duration" 
                            type="range" min="0" max="1" step="0.01" 
                            value={droneSequencerVoices[selectedDroneSequencerVoice].duration[selectedDroneSequencerStep]}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value);
                              setDroneSequencerVoices(prev => prev.map((voice, i) => 
                                i === selectedDroneSequencerVoice ? { ...voice, duration: voice.duration.map((d, si) => si === selectedDroneSequencerStep ? val : d) } : voice
                              ));
                            }}
                            className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Voice Sonic Editor */}
                  <div className="bg-white/5 border border-white/10 rounded-3xl p-4 @sm:p-8">
                    <div className="flex flex-col gap-8">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/5 pb-4">
                        <div className="flex flex-col gap-1">
                          <span className="text-[10px] text-white/40 uppercase tracking-widest font-black">Voice Sonic Editor</span>
                          <span className="text-[12px] text-emerald-400 font-black uppercase tracking-widest">
                            {droneSequencerVoices[selectedDroneSequencerVoice].name}
                          </span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="text-[10px] text-white/30 uppercase tracking-widest font-black">Waveform</span>
                          <select aria-label="Track waveform" 
                            value={droneSequencerVoices[selectedDroneSequencerVoice].type}
                            onChange={(e) => {
                              const val = e.target.value as VoiceWave;
                              setDroneSequencerVoices(prev => prev.map((voice, i) => 
                                i === selectedDroneSequencerVoice ? { ...voice, type: val } : voice
                              ));
                            }}
                            className="bg-black/40 text-[10px] px-4 py-2 rounded-full border border-white/10 text-white uppercase tracking-widest font-black focus:outline-none focus:border-emerald-500/50"
                          >
                            <option value="sine">Sine</option>
                            <option value="triangle">Triangle</option>
                            <option value="square">Square</option>
                            <option value="sawtooth">Sawtooth</option>
                            <option value="auto">Noise</option>
                            <RackWaves />
                          </select>
                        </div>
                      </div>

                      <div className="space-y-5">
                        <div className="space-y-4">
                          <div className="flex justify-between items-center text-[10px] uppercase tracking-widest font-black text-white/60">
                            <span>Attack</span>
                            <span className="text-emerald-400 bg-emerald-500/10 px-3 py-1 rounded text-xs">{Math.round(droneSequencerVoices[selectedDroneSequencerVoice].adsr.attack * 100) / 100}s</span>
                          </div>
                          <input aria-label="Track attack in seconds" 
                            type="range" min="0.01" max="1" step="0.01"
                            value={droneSequencerVoices[selectedDroneSequencerVoice].adsr.attack}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value);
                              setDroneSequencerVoices(prev => prev.map((voice, i) => 
                                i === selectedDroneSequencerVoice ? { ...voice, adsr: { ...voice.adsr, attack: val } } : voice
                              ));
                            }}
                            className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                          />
                        </div>

                        <div className="space-y-4">
                          <div className="flex justify-between items-center text-[10px] uppercase tracking-widest font-black text-white/60">
                            <span>Decay</span>
                            <span className="text-emerald-400 bg-emerald-500/10 px-3 py-1 rounded text-xs">{Math.round(droneSequencerVoices[selectedDroneSequencerVoice].adsr.decay * 100) / 100}s</span>
                          </div>
                          <input aria-label="Track decay in seconds" 
                            type="range" min="0.01" max="1" step="0.01"
                            value={droneSequencerVoices[selectedDroneSequencerVoice].adsr.decay}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value);
                              setDroneSequencerVoices(prev => prev.map((voice, i) => 
                                i === selectedDroneSequencerVoice ? { ...voice, adsr: { ...voice.adsr, decay: val } } : voice
                              ));
                            }}
                            className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                          />
                        </div>

                        <div className="space-y-4">
                          <div className="flex justify-between items-center text-[10px] uppercase tracking-widest font-black text-white/60">
                            <span>Sustain</span>
                            <span className="text-emerald-400 bg-emerald-500/10 px-3 py-1 rounded text-xs">{Math.round(droneSequencerVoices[selectedDroneSequencerVoice].adsr.sustain * 100)}%</span>
                          </div>
                          <input aria-label="Track sustain" 
                            type="range" min="0" max="1" step="0.01" 
                            value={droneSequencerVoices[selectedDroneSequencerVoice].adsr.sustain}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value);
                              setDroneSequencerVoices(prev => prev.map((voice, i) => 
                                i === selectedDroneSequencerVoice ? { ...voice, adsr: { ...voice.adsr, sustain: val } } : voice
                              ));
                            }}
                            className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                          />
                        </div>

                        <div className="space-y-4">
                          <div className="flex justify-between items-center text-[10px] uppercase tracking-widest font-black text-white/60">
                            <span>Release</span>
                            <span className="text-emerald-400 bg-emerald-500/10 px-3 py-1 rounded text-xs">{Math.round(droneSequencerVoices[selectedDroneSequencerVoice].adsr.release * 100) / 100}s</span>
                          </div>
                          <input aria-label="Track release in seconds" 
                            type="range" min="0.01" max="2" step="0.01"
                            value={droneSequencerVoices[selectedDroneSequencerVoice].adsr.release}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value);
                              setDroneSequencerVoices(prev => prev.map((voice, i) => 
                                i === selectedDroneSequencerVoice ? { ...voice, adsr: { ...voice.adsr, release: val } } : voice
                              ));
                            }}
                            className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Sequencer Effects Chain */}
                <section className="border-t border-white/10 pt-10">
                  <label className="text-[11px] text-white/40 uppercase tracking-[0.3em] block mb-4 font-black">Sequencer Effects Chain</label>

                  <div className="grid grid-cols-1 gap-8">
                    {/* Character Module */}
                    <div className="bg-white/5 p-6 rounded-3xl border border-white/10 space-y-6">
                      <div className="flex items-center gap-3 mb-2">
                        <div className="w-8 h-8 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-500">
                          <Zap size={16} strokeWidth={3} />
                        </div>
                        <div>
                          <h3 className="text-[11px] font-black uppercase tracking-widest text-white leading-none mb-1">Character</h3>
                          <p className="text-[10px] text-white/40 uppercase tracking-tighter font-bold leading-none">Drive & Saturation</p>
                        </div>
                      </div>

                      <div role="group" aria-label="Character effect" className="grid grid-cols-3 gap-2">
                        {CHARACTER_EFFECTS.map((eff) => (
                          <button aria-pressed={seqCharacterEffect === eff.id}
                            key={eff.id}
                            onClick={() => { pickEffect(seqCharacterEffect, eff.id, setSeqCharacterEffect, setSeqCharacterParams); trackEffectChange('sequencer', 'character', eff.id); }}
                            className={`px-2 py-3 rounded-xl text-[10px] font-black uppercase tracking-tighter transition-all border ${
                              seqCharacterEffect === eff.id
                                ? 'bg-emerald-500 text-white border-emerald-500 shadow-lg shadow-emerald-500/20'
                                : 'bg-white/5 text-white/40 border-transparent hover:border-white/10'
                            }`}
                          >
                            {eff.name}
                          </button>
                        ))}
                      </div>

                      {seqCharacterEffect !== 'none' && (EFFECT_PARAMS[seqCharacterEffect] || []).map(paramDef => (
                        <div key={paramDef.id} className="space-y-2">
                          <div className="flex justify-between items-baseline">
                            <span className="text-[10px] text-white/40 uppercase font-black tracking-widest">{paramDef.label}</span>
                            <span className="font-mono text-[10px] font-black text-emerald-400">{Math.round((seqCharacterParams[paramDef.id] ?? paramDef.default) * 100)}%</span>
                          </div>
                          <input aria-label={`Character: ${paramDef.label}`}
                            type="range" min={paramDef.min ?? 0} max={paramDef.max ?? 1} step={paramDef.step ?? 0.01}
                            value={seqCharacterParams[paramDef.id] ?? paramDef.default}
                            onChange={(e) => setSeqCharacterParams(prev => ({ ...prev, [paramDef.id]: parseFloat(e.target.value) }))}
                            className="w-full accent-emerald-500 h-1 bg-white/10 rounded-lg appearance-none cursor-pointer"
                          />
                        </div>
                      ))}
                    </div>

                    {/* Movement Module */}
                    <div className="bg-white/5 p-6 rounded-3xl border border-white/10 space-y-6">
                      <div className="flex items-center gap-3 mb-2">
                        <div className="w-8 h-8 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-500">
                          <Wind size={16} strokeWidth={3} />
                        </div>
                        <div>
                          <h3 className="text-[11px] font-black uppercase tracking-widest text-white leading-none mb-1">Movement</h3>
                          <p className="text-[10px] text-white/40 uppercase tracking-tighter font-bold leading-none">Modulation & Warp</p>
                        </div>
                      </div>

                      <div role="group" aria-label="Movement effect" className="grid grid-cols-3 gap-2">
                        {MOVEMENT_EFFECTS.map((eff) => (
                          <button aria-pressed={seqMovementEffect === eff.id}
                            key={eff.id}
                            onClick={() => { pickEffect(seqMovementEffect, eff.id, setSeqMovementEffect, setSeqMovementParams); trackEffectChange('sequencer', 'movement', eff.id); }}
                            className={`px-2 py-3 rounded-xl text-[10px] font-black uppercase tracking-tighter transition-all border ${
                              seqMovementEffect === eff.id
                                ? 'bg-emerald-500 text-white border-emerald-500 shadow-lg shadow-emerald-500/20'
                                : 'bg-white/5 text-white/40 border-transparent hover:border-white/10'
                            }`}
                          >
                            {eff.name}
                          </button>
                        ))}
                      </div>

                      {seqMovementEffect !== 'none' && (EFFECT_PARAMS[seqMovementEffect] || []).map(paramDef => (
                        <div key={paramDef.id} className="space-y-2">
                          <div className="flex justify-between items-baseline">
                            <span className="text-[10px] text-white/40 uppercase font-black tracking-widest">{paramDef.label}</span>
                            <span className="font-mono text-[10px] font-black text-emerald-400">{Math.round((seqMovementParams[paramDef.id] ?? paramDef.default) * 100)}%</span>
                          </div>
                          <input aria-label={`Movement: ${paramDef.label}`}
                            type="range" min={paramDef.min ?? 0} max={paramDef.max ?? 1} step={paramDef.step ?? 0.01}
                            value={seqMovementParams[paramDef.id] ?? paramDef.default}
                            onChange={(e) => setSeqMovementParams(prev => ({ ...prev, [paramDef.id]: parseFloat(e.target.value) }))}
                            className="w-full accent-emerald-500 h-1 bg-white/10 rounded-lg appearance-none cursor-pointer"
                          />
                        </div>
                      ))}
                    </div>

                    {/* Diffusion Module */}
                    <div className="bg-white/5 p-6 rounded-3xl border border-white/10 space-y-6">
                      <div className="flex items-center gap-3 mb-2">
                        <div className="w-8 h-8 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-500">
                          <Cloud size={16} strokeWidth={3} />
                        </div>
                        <div>
                          <h3 className="text-[11px] font-black uppercase tracking-widest text-white leading-none mb-1">Diffusion</h3>
                          <p className="text-[10px] text-white/40 uppercase tracking-tighter font-bold leading-none">Time & Space</p>
                        </div>
                      </div>

                      <div role="group" aria-label="Diffusion effect" className="grid grid-cols-3 gap-2">
                        {DIFFUSION_EFFECTS.map((eff) => (
                          <button aria-pressed={seqDiffusionEffect === eff.id}
                            key={eff.id}
                            onClick={() => { pickEffect(seqDiffusionEffect, eff.id, setSeqDiffusionEffect, setSeqDiffusionParams); trackEffectChange('sequencer', 'diffusion', eff.id); }}
                            className={`px-2 py-3 rounded-xl text-[10px] font-black uppercase tracking-tighter transition-all border ${
                              seqDiffusionEffect === eff.id
                                ? 'bg-emerald-500 text-white border-emerald-500 shadow-lg shadow-emerald-500/20'
                                : 'bg-white/5 text-white/40 border-transparent hover:border-white/10'
                            }`}
                          >
                            {eff.name}
                          </button>
                        ))}
                      </div>

                      {seqDiffusionEffect !== 'none' && (EFFECT_PARAMS[seqDiffusionEffect] || []).map(paramDef => (
                        <div key={paramDef.id} className="space-y-2">
                          <div className="flex justify-between items-baseline">
                            <span className="text-[10px] text-white/40 uppercase font-black tracking-widest">{paramDef.label}</span>
                            <span className="font-mono text-[10px] font-black text-emerald-400">{Math.round((seqDiffusionParams[paramDef.id] ?? paramDef.default) * 100)}%</span>
                          </div>
                          <input aria-label={`Diffusion: ${paramDef.label}`}
                            type="range" min={paramDef.min ?? 0} max={paramDef.max ?? 1} step={paramDef.step ?? 0.01}
                            value={seqDiffusionParams[paramDef.id] ?? paramDef.default}
                            onChange={(e) => setSeqDiffusionParams(prev => ({ ...prev, [paramDef.id]: parseFloat(e.target.value) }))}
                            className="w-full accent-emerald-500 h-1 bg-white/10 rounded-lg appearance-none cursor-pointer"
                          />
                        </div>
                      ))}
                    </div>

                    {/* Texture Module */}
                    <div className="bg-white/5 p-6 rounded-3xl border border-white/10 space-y-6">
                      <div className="flex items-center gap-3 mb-2">
                        <div className="w-8 h-8 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-600">
                          <Waves size={16} strokeWidth={3} />
                        </div>
                        <div>
                          <h3 className="text-[11px] font-black uppercase tracking-widest text-white leading-none mb-1">Texture</h3>
                          <p className="text-[10px] text-white/40 uppercase tracking-tighter font-bold leading-none">Grit & Noise</p>
                        </div>
                      </div>

                      <div role="group" aria-label="Texture effect" className="grid grid-cols-3 gap-2">
                        {TEXTURE_EFFECTS.map((eff) => (
                          <button aria-pressed={seqTextureEffect === eff.id}
                            key={eff.id}
                            onClick={() => { pickEffect(seqTextureEffect, eff.id, setSeqTextureEffect, setSeqTextureParams); trackEffectChange('sequencer', 'texture', eff.id); }}
                            className={`px-2 py-3 rounded-xl text-[10px] font-black uppercase tracking-tighter transition-all border ${
                              seqTextureEffect === eff.id
                                ? 'bg-emerald-500 text-white border-emerald-500 shadow-lg'
                                : 'bg-white/5 text-white/40 border-transparent hover:border-white/10'
                            }`}
                          >
                            {eff.name}
                          </button>
                        ))}
                      </div>

                      {seqTextureEffect !== 'none' && (EFFECT_PARAMS[seqTextureEffect] || []).map(paramDef => (
                        <div key={paramDef.id} className="space-y-2">
                          <div className="flex justify-between items-baseline">
                            <span className="text-[10px] text-white/40 uppercase font-black tracking-widest">{paramDef.label}</span>
                            <span className="font-mono text-[10px] font-black text-white">{Math.round((seqTextureParams[paramDef.id] ?? paramDef.default) * 100)}%</span>
                          </div>
                          <input aria-label={`Texture: ${paramDef.label}`}
                            type="range" min={paramDef.min ?? 0} max={paramDef.max ?? 1} step={paramDef.step ?? 0.01}
                            value={seqTextureParams[paramDef.id] ?? paramDef.default}
                            onChange={(e) => setSeqTextureParams(prev => ({ ...prev, [paramDef.id]: parseFloat(e.target.value) }))}
                            className="w-full accent-emerald-500 h-1 bg-white/10 rounded-lg appearance-none cursor-pointer"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                </section>
                <p className="text-[10px] text-white/20 uppercase tracking-widest font-black mt-4 text-center">Shift+Click steps to toggle quickly</p>
              </div>
            </section>
          </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Visuals Settings Panel */}
      <AnimatePresence>
        {showVisualsModule && (
          <motion.div role="dialog" aria-label="Visual engine" tabIndex={-1}
            initial={{ opacity: 0, x: 400 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 400 }}
            className={`menu-panel fixed top-0 right-0 bottom-0 sm:top-[calc(var(--header-h,0px)+8px)] sm:right-4 sm:bottom-4 w-full sm:w-[480px] lg:w-[500px] max-w-full bg-[#0f172a] sm:squircle p-4 sm:p-5 z-50 shadow-2xl flex flex-col border-l sm:border border-white/10 text-white ${isPerformanceMode ? 'sm:w-[260px] lg:w-[260px] !p-4' : ''}`}
            style={getPerfOffset(4)}
          >
            <PanelKeys onClose={() => setShowVisualsModule(false)} />
            <div className={`flex justify-between items-center gap-2 ${isPerformanceMode ? 'mb-3' : 'mb-4 @sm:mb-5'}`}>
              <div className="flex items-center gap-3 @sm:gap-4 min-w-0">
                <div className={`${isPerformanceMode ? 'w-8 h-8' : 'w-10 h-10'} bg-emerald-500 rounded-xl flex items-center justify-center shadow-lg shadow-emerald-500/20`}>
                  <Sparkles className={`text-white ${isPerformanceMode ? 'w-4 h-4' : 'w-6 h-6'}`} />
                </div>
                <div>
                  <h2 className={`${isPerformanceMode ? 'text-sm' : 'text-xl @sm:text-2xl'} font-black uppercase tracking-tighter text-white`}>Visual Engine</h2>
                  <p className="text-[10px] text-emerald-400 uppercase tracking-[0.3em] font-bold">Scanning Visualization</p>
                </div>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <button role="switch" aria-checked={isVisualsEnabled} aria-label="Scan overlay" 
                  onClick={() => setIsVisualsEnabled(!isVisualsEnabled)}
                  className={`menu-switch w-11 h-6 shrink-0 rounded-full relative transition-colors ${isVisualsEnabled ? 'bg-emerald-500' : 'bg-white/10'}`}
                >
                  <div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${isVisualsEnabled ? 'left-6' : 'left-1'}`} />
                </button>
                <button aria-label="Close the visuals panel" onClick={() => setShowVisualsModule(false)} className="text-white/40 hover:text-white p-2 transition-colors">✕</button>
              </div>
            </div>
            
            <div className={`flex-1 overflow-y-auto pr-2 @sm:pr-4 custom-scrollbar ${isPerformanceMode ? 'space-y-4' : 'space-y-5 @sm:space-y-6'}`}>
              {/* Active Mode Indicator */}
              <section className={`bg-white/5 rounded-3xl border border-white/10 ${isPerformanceMode ? 'p-4' : 'p-6'}`}>
                <div className={`flex items-center justify-between ${isPerformanceMode ? 'mb-4' : 'mb-6'}`}>
                  <span className="text-[10px] font-bold uppercase tracking-widest text-white/40">Active Mode</span>
                  <span className="text-[10px] font-black uppercase tracking-widest text-white flex items-center gap-2">
                    <div className={`w-2 h-2 rounded-full animate-pulse ${visualColorMode === 'auto' ? 'bg-emerald-500 shadow-[0_0_10px_#10b981]' : 'bg-emerald-500 shadow-[0_0_10px_#10b981]'}`} />
                    {visualColorMode === 'auto' ? 'Auto' : 'Preset'}
                  </span>
                </div>
                
                <div className="grid grid-cols-2 gap-2 p-1 bg-white/5 rounded-2xl border border-white/10">
                  {([
                    { id: 'preset', label: 'Preset' },
                    { id: 'auto', label: 'Auto' }
                  ] as const).map((mode) => (
                    <button aria-pressed={visualColorMode === mode.id}
                      key={mode.id}
                      onClick={() => setVisualColorMode(mode.id)}
                      className={`py-2 rounded-xl transition-all text-[10px] font-black uppercase tracking-widest ${
                        visualColorMode === mode.id 
                          ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/20' 
                          : 'text-white/40 hover:text-white/60'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </section>
 
              {/* Preset Palettes */}
              {visualColorMode === 'preset' && (
                <section className={isPerformanceMode ? 'space-y-4' : 'space-y-6'}>
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] text-white/40 uppercase tracking-[0.3em] font-black">Palettes</label>
                    <Palette className="w-3 h-3 text-white/20" />
                  </div>
                  <div className={`grid gap-4 ${isPerformanceMode ? 'grid-cols-1' : 'grid-cols-2'}`}>
                    {VISUAL_PALETTES.map((p) => (
                      <button aria-pressed={visualPaletteName === p.name}
                        key={p.name}
                        onClick={() => {
                          setVisualPalette(p.colors);
                          setVisualPaletteName(p.name);
                          setVisualColorMode('preset');
                        }}
                        className={`rounded-2xl border flex flex-col gap-3 transition-all group relative overflow-hidden ${isPerformanceMode ? 'p-3' : 'p-4'} ${
                          visualPaletteName === p.name
                            ? 'bg-white/10 border-white/30 shadow-lg'
                            : 'bg-white/5 border-white/5 hover:border-white/10'
                        }`}
                      >
                        <span className={`text-[10px] font-black uppercase tracking-widest transition-colors ${
                          visualPaletteName === p.name ? 'text-white' : 'text-white/40 group-hover:text-white/60'
                        }`}>{p.name}</span>
                        <div className="flex h-2 w-full rounded-full overflow-hidden shadow-inner">
                          {p.colors.map((c, i) => (
                            <div key={i} className="flex-1" style={{ backgroundColor: c }} />
                          ))}
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* Auto Palette Preview */}
              {visualColorMode === 'auto' && (
                <section className={isPerformanceMode ? 'space-y-4' : 'space-y-6'}>
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] text-white/40 uppercase tracking-[0.3em] font-black">Sampled Colors</label>
                    <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  </div>
                  <div className={`bg-white/5 rounded-3xl border border-white/10 ${isPerformanceMode ? 'p-4' : 'p-6'}`}>
                    <div className="flex h-8 w-full rounded-xl overflow-hidden shadow-2xl border border-white/10">
                      {autoPalette.length > 0 ? autoPalette.map((c, i) => (
                        <div key={i} className="flex-1" style={{ backgroundColor: c }} />
                      )) : (
                        <div className="w-full flex items-center justify-center bg-white/5 text-[10px] text-white/20 uppercase font-black tracking-widest">Sampling Media...</div>
                      )}
                    </div>
                    <p className="text-[10px] text-white/30 uppercase font-bold tracking-widest mt-4 text-center">Colors extracted from background</p>
                  </div>
                </section>
              )}

              {/* Evolution Controls */}
              <section className={isPerformanceMode ? 'space-y-4' : 'space-y-6'}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-3 h-3 text-emerald-400" />
                    <label className="text-[11px] text-white/40 uppercase tracking-[0.3em] font-black">Visual Evolution</label>
                  </div>
                  <button aria-label={`Visual evolution: ${isVisualsEvolving ? 'Active' : 'Static'}`} aria-pressed={isVisualsEvolving} 
                    onClick={() => setIsVisualsEvolving(!isVisualsEvolving)}
                    className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest transition-all ${isVisualsEvolving ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/20' : 'bg-white/10 text-white/40 border border-white/10'}`}
                  >
                    {isVisualsEvolving ? 'Active' : 'Static'}
                  </button>
                </div>
                
                <div className={`bg-white/5 rounded-3xl border border-white/10 ${isPerformanceMode ? 'p-4' : 'p-6'} space-y-6`}>
                  <div className="space-y-4">
                    <div className="flex justify-between text-[10px] font-black uppercase tracking-widest">
                      <span>Evolution Rate</span>
                      <span className="text-emerald-400">{(visualsEvolutionAmount * 100).toFixed(0)}%</span>
                    </div>
                    <input aria-label="Visual evolution rate" 
                      type="range" min="0" max="1" step="0.01" value={visualsEvolutionAmount}
                      onChange={(e) => setVisualsEvolutionAmount(parseFloat(e.target.value))}
                      className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                    />
                  </div>

                  <div className="flex items-center justify-between pt-4 border-t border-white/5">
                    <div className="flex items-center gap-2">
                      <Link2 className="w-3 h-3 text-white/40" />
                      <span className="text-[10px] font-black uppercase tracking-widest text-white/40">Link All Modules</span>
                    </div>
                    <button role="switch" aria-checked={isEvolutionLinked} aria-label="Link all evolution" 
                      onClick={() => setIsEvolutionLinked(!isEvolutionLinked)}
                      className={`menu-switch w-11 h-6 shrink-0 rounded-full relative transition-colors ${isEvolutionLinked ? 'bg-emerald-500' : 'bg-white/10'}`}
                    >
                      <div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${isEvolutionLinked ? 'left-6' : 'left-1'}`} />
                    </button>
                  </div>
                </div>
              </section>

              {/* Background Filters */}
              <section className={isPerformanceMode ? 'space-y-4' : 'space-y-6'}>
                <div className="flex items-center justify-between">
                  <label className="text-[11px] text-white/40 uppercase tracking-[0.3em] font-black">Filters</label>
                  <span className="text-[10px] text-white/20 uppercase tracking-widest font-black">Post-Process</span>
                </div>
                <div className={`grid gap-3 ${isPerformanceMode ? 'grid-cols-1' : 'grid-cols-2'}`}>
                  {BACKGROUND_FILTERS.map((filter) => (
                    <button aria-pressed={visualBackgroundFilter === filter.id}
                      key={filter.id}
                      onClick={() => setVisualBackgroundFilter(filter.id)}
                      className={`py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all border ${
                        visualBackgroundFilter === filter.id 
                          ? 'bg-emerald-500 text-white border-emerald-500 shadow-lg' 
                          : 'bg-white/5 text-white/40 border-transparent hover:border-white/10'
                      }`}
                    >
                      {filter.label}
                    </button>
                  ))}
                </div>
              </section>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Recording Settings Panel */}
      <AnimatePresence>
        {showRecordingSettings && (
          <motion.div role="dialog" aria-label="Recording settings" tabIndex={-1}
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            className="menu-panel fixed top-[calc(var(--header-h,72px)+8px)] right-4 left-4 sm:left-auto sm:w-80 max-h-[calc(100dvh-var(--header-h,72px)-24px)] bg-[#0f172a]/95 backdrop-blur-xl rounded-2xl shadow-2xl border border-white/10 z-50 overflow-hidden flex flex-col"
          >
            <PanelKeys onClose={() => setShowRecordingSettings(false)} />
            <div className="p-4 border-b border-white/10 bg-white/5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Video className="w-4 h-4 text-emerald-400" />
                <h2 className="text-xs font-black uppercase tracking-widest text-white">Recording Settings</h2>
              </div>
              <button aria-label="Close recording settings" 
                onClick={() => setShowRecordingSettings(false)}
                className="p-1 hover:bg-white/10 rounded-full transition-colors"
              >
                <X className="w-3.5 h-3.5 text-white/40" />
              </button>
            </div>
            
            <div className="p-4 space-y-4 overflow-y-auto flex-1">
              {/* Mode Selection */}
              <div className="space-y-2">
                <label className="text-[10px] font-bold uppercase tracking-widest text-white/40">Output Mode</label>
                <div className="grid grid-cols-3 gap-1 p-1 bg-white/5 rounded-lg border border-white/10">
                  {([
                    { id: 'audio', label: 'Audio', icon: Music },
                    { id: 'video', label: 'Video', icon: Video },
                    { id: 'both', label: 'Both', icon: Layers }
                  ] as const).map((mode) => (
                    <button aria-pressed={recordingMode === mode.id}
                      key={mode.id}
                      onClick={() => setRecordingMode(mode.id)}
                      className={`flex flex-col items-center gap-1 py-2 rounded-md transition-all ${
                        recordingMode === mode.id 
                          ? 'bg-emerald-500 text-white shadow-lg' 
                          : 'text-white/40 hover:text-white/60'
                      }`}
                    >
                      <mode.icon className="w-3.5 h-3.5" />
                      <span className="text-[10px] font-bold uppercase">{mode.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Format Selection */}
              <RecordingFormatPicker
                title={recordingMode === 'audio' ? 'Audio Format' : 'Video Format'}
                formats={recordingFormats}
                value={recordingMode === 'audio' ? audioFormat : videoFormat}
                onChange={recordingMode === 'audio' ? setAudioFormat : setVideoFormat}
              />
              {recordingProblem && (
                <p role="alert" className="text-[11px] text-amber-200 leading-relaxed">{recordingProblem}</p>
              )}

              {/* Capture Mode */}
              {(recordingMode === 'video' || recordingMode === 'both') && (
                <div className="space-y-2">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-white/40">Capture</label>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-white/5 rounded-lg border border-white/10">
                    {([
                      { id: 'visualization', label: 'Visuals Only' },
                      { id: 'full', label: 'Full Interface' }
                    ] as const).map((mode) => (
                      <button aria-pressed={recordingCapture === mode.id}
                        key={mode.id}
                        onClick={() => setRecordingCapture(mode.id)}
                        className={`flex flex-col items-center gap-1 py-2 rounded-md transition-all ${
                          recordingCapture === mode.id
                            ? 'bg-emerald-500 text-white shadow-lg'
                            : 'text-white/40 hover:text-white/60'
                        }`}
                      >
                        <span className="text-[10px] font-bold uppercase">{mode.label}</span>
                      </button>
                    ))}
                  </div>
                  {recordingCapture === 'full' && (
                    <p className="text-[10px] text-white/40 italic">Your browser will ask you to select a tab or window to capture.</p>
                  )}
                </div>
              )}

              {/* Resolution */}
              {(recordingMode === 'video' || recordingMode === 'both') && (
                <div className="space-y-2">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-white/40">Resolution — Landscape</label>
                  <div className="grid grid-cols-4 gap-1 p-1 bg-white/5 rounded-lg border border-white/10">
                    {([
                      { id: '720p', label: '720p' },
                      { id: '1080p', label: '1080p' },
                      { id: '1440p', label: '1440p' },
                      { id: '4k', label: '4K' }
                    ] as const).map((res) => (
                      <button aria-pressed={recordingResolution === res.id}
                        key={res.id}
                        onClick={() => setRecordingResolution(res.id)}
                        className={`py-2 rounded-md transition-all text-[10px] font-bold uppercase ${
                          recordingResolution === res.id
                            ? 'bg-emerald-500 text-white shadow-lg'
                            : 'text-white/40 hover:text-white/60'
                        }`}
                      >
                        {res.label}
                      </button>
                    ))}
                  </div>
                  <label className="text-[10px] font-bold uppercase tracking-widest text-white/40">Resolution — Vertical (9:16)</label>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-white/5 rounded-lg border border-white/10">
                    {([
                      { id: '1080v', label: '1080×1920', desc: 'TikTok / Shorts' },
                      { id: '1440v', label: '1440×2560', desc: 'High-Res Vertical' }
                    ] as const).map((res) => (
                      <button aria-pressed={recordingResolution === res.id}
                        key={res.id}
                        onClick={() => setRecordingResolution(res.id)}
                        className={`py-2 rounded-md transition-all ${
                          recordingResolution === res.id
                            ? 'bg-emerald-500 text-white shadow-lg'
                            : 'text-white/40 hover:text-white/60'
                        }`}
                      >
                        <span className="text-[10px] font-bold uppercase block">{res.label}</span>
                        <span className="text-[10px] opacity-60 block">{res.desc}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Quality Selection: a WAV has no bit rate to choose */}
              {recordingFormat?.mimeType !== null && <div className="space-y-2">
                <label className="text-[10px] font-bold uppercase tracking-widest text-white/40">Quality Profile</label>
                <div className="space-y-1">
                  {([
                    { id: 'studio', label: 'Studio', audio: '510kbps Audio', video: '15Mbps Video' },
                    { id: 'high', label: 'High (YouTube/TikTok)', audio: '320kbps Audio', video: '8Mbps Video' },
                    { id: 'medium', label: 'Medium / Standard', audio: '192kbps Audio', video: '4Mbps Video' },
                    { id: 'low', label: 'Low / Mobile', audio: '96kbps Audio', video: '1.5Mbps Video' }
                  ] as const).map((q) => (
                    <button aria-pressed={recordingQuality === q.id}
                      key={q.id}
                      onClick={() => setRecordingQuality(q.id)}
                      className={`w-full text-left p-2 rounded-lg border transition-all ${
                        recordingQuality === q.id
                          ? 'bg-emerald-500 border-emerald-500 text-white shadow-lg shadow-emerald-500/20'
                          : 'border-transparent hover:bg-white/5 text-white/40'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className={`text-[10px] font-bold uppercase ${recordingQuality === q.id ? 'text-white' : 'text-white/60'}`}>
                          {q.label}
                        </span>
                        {recordingQuality === q.id && <div className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />}
                      </div>
                      <p className="text-[10px] text-white/40 mt-0.5">{{ audio: q.audio, video: q.video, both: `${q.audio} | ${q.video}` }[recordingMode]}</p>
                    </button>
                  ))}
                </div>
              </div>}

              <BouncePanel
                state={bounce.state}
                onBounce={bounce.bounce}
                isVideo={mediaType === 'video'}
                isRecording={isRecording}
              />

              {/* Social Platform Tips */}
              <div className="p-3 bg-emerald-500/10 rounded-xl border border-emerald-500/20">
                <div className="flex items-center gap-2 mb-1.5">
                  <Info className="w-3 h-3 text-emerald-400" />
                  <span className="text-[10px] font-black uppercase tracking-widest text-emerald-400">Compatibility Tip</span>
                </div>
                <p className="text-[10px] text-white/60 leading-relaxed">
                  {recordingMode === 'audio' ? (
                    <><b>WAV</b> opens everywhere and suits editing or a DAW. The smaller formats are for sharing.</>
                  ) : (
                    <>For <b>QuickTime Player</b>, <b>TikTok</b>, and <b>Instagram</b>, use <b>MP4 (H.264)</b>.
                    YouTube handles <b>WebM</b> perfectly.
                    {!recordingFormats.some(f => f.id === 'mp4') && <><br /><span className="opacity-60 italic">This browser can't make MP4; Chrome, Edge and Safari can.</span></>}</>
                  )}
                </p>
              </div>
            </div>
            
            <div className="p-4 bg-black/5 flex gap-2">
              <button 
                onClick={() => {
                  setShowRecordingSettings(false);
                  startRecording();
                }}
                className="flex-1 bg-emerald-500 text-white py-2 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-emerald-600 transition-colors"
              >
                Start Recording
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <BounceProgress state={bounce.state} progress={bounce.progress} onCancel={bounce.cancel} />

      {/* Settings Overlay */}
      <AnimatePresence>
        {showSettings && (
          <motion.div role="dialog" aria-label="Optical scanning synth" tabIndex={-1} 
            initial={{ opacity: 0, x: 400 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 400 }}
            className={`menu-panel fixed top-0 right-0 bottom-0 sm:top-[calc(var(--header-h,0px)+8px)] sm:right-4 sm:bottom-4 w-full sm:w-[480px] lg:w-[500px] max-w-full bg-[#0f172a] sm:squircle p-4 sm:p-5 z-50 shadow-2xl flex flex-col border-l sm:border border-white/10 text-white ${isPerformanceMode ? 'sm:w-[260px] lg:w-[260px] !p-4' : ''}`}
            style={getPerfOffset(1)}
          >
            <PanelKeys onClose={() => setShowSettings(false)} />
            <div className={`flex justify-between items-center gap-2 ${isPerformanceMode ? 'mb-3' : 'mb-4 @sm:mb-5'}`}>
              <div className="flex items-center gap-3 @sm:gap-4 min-w-0">
                <div className={`${isPerformanceMode ? 'w-8 h-8' : 'w-10 h-10'} bg-emerald-500 rounded-xl flex items-center justify-center shadow-lg shadow-emerald-500/20`}>
                  <Zap className={`text-white ${isPerformanceMode ? 'w-4 h-4' : 'w-6 h-6'}`} />
                </div>
                <div>
                  <h2 className={`${isPerformanceMode ? 'text-sm' : 'text-xl @sm:text-2xl'} font-black uppercase tracking-tighter text-white`}>Optical Scanning Synth</h2>
                  <p className="text-[10px] text-emerald-400 uppercase tracking-[0.3em] font-bold">Optical Engine</p>
                </div>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <button role="switch" aria-checked={isSynthMatrixEnabled} aria-label="Optical synth" 
                  onClick={() => setIsSynthMatrixEnabled(!isSynthMatrixEnabled)}
                  className={`menu-switch w-11 h-6 shrink-0 rounded-full relative transition-colors ${isSynthMatrixEnabled ? 'bg-emerald-500' : 'bg-white/10'}`}
                >
                  <div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${isSynthMatrixEnabled ? 'left-6' : 'left-1'}`} />
                </button>
                <button aria-label="Close the optical panel" onClick={() => setShowSettings(false)} className="text-white/40 hover:text-white p-2 transition-colors">✕</button>
              </div>
            </div>
            
            <div className={`flex-1 overflow-y-auto pr-2 @sm:pr-4 custom-scrollbar ${isPerformanceMode ? 'space-y-3' : 'space-y-5 @sm:space-y-6'}`}>
              {/* Patches — fastest way to change everything */}
              <section>
                <div className={`flex items-center justify-between ${isPerformanceMode ? 'mb-4' : 'mb-6'}`}>
                  <label className="text-[10px] text-white/40 uppercase tracking-[0.3em] font-black">Patches</label>
                  <span className="text-[10px] text-white/20 uppercase tracking-widest font-black">Presets</span>
                </div>
                <div className="relative">
                  <select aria-label="Patch"
                    value={activePatch ?? ''}
                    onChange={(e) => applyPatch(Number(e.target.value))}
                    className="w-full bg-white/5 border border-white/10 rounded-2xl pl-4 pr-10 py-4 text-[12px] text-white outline-none focus:border-emerald-500/50 font-mono appearance-none cursor-pointer hover:bg-white/10 transition-all"
                  >
                    <option value="" disabled className="bg-[#0a0a0a]">Select a Patch Preset...</option>
                    {([['Rack', true], ['Classic', false]] as const).map(([group, isRack]) => (
                      <optgroup key={group} label={group} className="bg-[#0a0a0a]">
                        {PATCHES.map((patch, idx) => 'rack' in patch.settings === isRack && (
                          <option key={patch.name} value={idx} className="bg-[#0a0a0a]">{patch.name}</option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                  <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-white/40">
                    <ChevronDown className="w-4 h-4" />
                  </div>
                </div>
                {activePatch != null && PATCHES[activePatch] && (
                  <p className="text-[11px] leading-snug text-white/55 px-1">{PATCHES[activePatch].description}</p>
                )}
              </section>

              <YourPatches
                patchNow={patchNow} onOpen={openPatch} compact={isPerformanceMode}
                hasPicture={image !== null && !videoUrl && !isWebcamActive} picture={() => pictureData(imageRef.current)}
              />

              {/* Signal Sources */}
              <section className={isPerformanceMode ? 'space-y-3' : 'space-y-6'}>
                <div className="flex items-center justify-between">
                  <label className="text-[10px] text-white/40 uppercase tracking-[0.3em] font-black">Signal Sources</label>
                  <span className="text-[10px] text-white/20 uppercase tracking-widest font-black">Inputs</span>
                </div>
                <div className="grid grid-cols-1 gap-3">
                  {/* File Upload */}
                  <motion.div
                    whileHover={{ scale: 1.01 }}
                    whileTap={{ scale: 0.99 }}
                    {...asButton(() => document.getElementById('image-input-settings')?.click())}
                    className={`bg-white/5 border border-white/10 rounded-2xl flex items-center gap-4 cursor-pointer hover:bg-emerald-500/5 hover:border-emerald-500/30 transition-all group ${isPerformanceMode ? 'p-3' : 'p-4'}`}
                  >
                    <div className={`${isPerformanceMode ? 'w-8 h-8' : 'w-10 h-10'} rounded-xl bg-white/10 flex items-center justify-center group-hover:bg-emerald-500 group-hover:text-white transition-all`}>
                      <Upload className={isPerformanceMode ? 'w-4 h-4' : 'w-5 h-5'} />
                    </div>
                    <div>
                      <p className="text-[10px] font-black uppercase tracking-widest text-white">Upload Local File</p>
                      <p className="text-[10px] text-white/40 font-bold uppercase tracking-widest">Image or Video</p>
                    </div>
                    <input id="image-input-settings" type="file" accept="image/*,video/*" className="hidden" onClick={() => { void initAudio(); }} onChange={handleMediaUpload} />
                  </motion.div>

                  {/* Camera */}
                  <motion.div
                    whileHover={{ scale: 1.01 }}
                    whileTap={{ scale: 0.99 }}
                    {...asButton(() => void toggleWebcam())} aria-pressed={isWebcamActive}
                    className={`bg-white/5 border border-white/10 rounded-2xl p-4 flex items-center gap-4 cursor-pointer hover:bg-emerald-500/5 hover:border-emerald-500/30 transition-all group ${isWebcamActive ? 'border-emerald-500/50 bg-emerald-500/5' : ''}`}
                  >
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all ${isWebcamActive ? 'bg-emerald-500 text-white' : 'bg-white/10 group-hover:bg-emerald-500 group-hover:text-white'}`}>
                      <Camera className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-[11px] font-black uppercase tracking-widest text-white">Live Camera</p>
                      <p className="text-[10px] text-white/40 font-bold uppercase tracking-widest">{isWebcamActive ? 'Active' : 'Stream'}</p>
                    </div>
                  </motion.div>

                </div>
              </section>

              {/* Scanning Presets — choose scan pattern */}
              <section>
                <label className={`text-[11px] text-white/40 uppercase tracking-[0.3em] block font-black ${isPerformanceMode ? 'mb-4' : 'mb-6'}`}>Scanning Presets</label>
                <div className="space-y-4">
                  <select aria-label="Scanning preset"
                    value={activePreset}
                    onChange={(e) => {
                      const idx = parseInt(e.target.value);
                      const preset = SCAN_PRESETS[idx];
                      setActivePreset(idx);
                      setFormulaX(preset.formulaX);
                      setFormulaY(preset.formulaY);
                      setScanTime(0);
                      scanTimeRef.current = 0;
                    }}
                    className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-4 text-[11px] text-white outline-none focus:border-emerald-500/50 font-black uppercase tracking-widest"
                  >
                    {SCAN_PRESETS.map((preset, idx) => (
                      <option key={preset.name} value={idx} className="bg-[#0f172a]">
                        {preset.name}
                      </option>
                    ))}
                  </select>
                  {activePreset !== undefined && SCAN_PRESETS[activePreset] && (
                    <div className="p-4 bg-white/5 rounded-xl border border-white/10">
                      <p className="text-[10px] text-white/60 font-black uppercase tracking-widest leading-relaxed">
                        {SCAN_PRESETS[activePreset].description}
                      </p>
                    </div>
                  )}
                </div>
              </section>

              {/* Engine Parameters */}
              <section>
                <label className={`text-[10px] text-white/40 uppercase tracking-[0.3em] block font-black ${isPerformanceMode ? 'mb-4' : 'mb-6'}`}>Engine Parameters</label>
                <div className={`bg-white/5 rounded-3xl border border-white/10 shadow-inner ${isPerformanceMode ? 'p-3 space-y-3' : 'p-5 space-y-5'}`}>
                  <div className={`grid gap-4 ${isPerformanceMode ? 'grid-cols-1' : '@sm:grid-cols-2 @sm:gap-8'}`}>
                    {/* Frequency Range */}
                    <div className="space-y-3">
                      <div className="flex justify-between items-baseline">
                        <span className="text-[10px] text-white/80 uppercase font-black tracking-widest">Base Freq</span>
                        <span className="font-mono text-[10px] font-black text-emerald-400">{Math.round(baseFreq)}Hz</span>
                      </div>
                      <input aria-label="Base frequency in hertz" 
                        type="range" 
                        min="20" 
                        max="1000" 
                        value={baseFreq} 
                        onChange={(e) => setBaseFreq(parseInt(e.target.value))}
                        className="w-full accent-emerald-500 h-1.5 bg-white/10 rounded-lg appearance-none cursor-pointer" 
                      />
                    </div>
                    <div className="space-y-3">
                      <div className="flex justify-between items-baseline">
                        <span className="text-[10px] text-white/80 uppercase font-black tracking-widest">Freq Spread</span>
                        <span className="font-mono text-[10px] font-black text-emerald-400">{Math.round(freqRange)}Hz{voiceCount !== 16 && pitchMode !== 'picture' ? ` · ${Math.round(bandSemis(voiceCount, baseFreq, freqRange) * (voiceCount - 1))} st` : pitchMode === 'octaves' ? ` · ${Math.round(voiceSpacingSemis(SAMPLE_POINTS, baseFreq, freqRange) * (SAMPLE_POINTS - 1))} st` : ''}</span>
                      </div>
                      <input aria-label="Frequency spread in hertz" 
                        type="range" 
                        min="0" 
                        max="2000" 
                        value={freqRange} 
                        onChange={(e) => setFreqRange(parseInt(e.target.value))}
                        className="w-full accent-emerald-500 h-1.5 bg-white/10 rounded-lg appearance-none cursor-pointer" 
                      />
                    </div>
                    {pitchMode === 'picture' ? null : pitchMode === 'octaves' ? (
                    <div className="space-y-3">
                      <div className="flex justify-between items-baseline">
                        <span className="text-[10px] text-white/80 uppercase font-black tracking-widest">Pitch Mod</span>
                        <span className="font-mono text-[10px] font-black text-emerald-400">{pitchModSemis} st</span>
                      </div>
                      <input
                        type="range"
                        aria-label="Pitch mod in semitones"
                        min="0"
                        max="36"
                        value={pitchModSemis}
                        onChange={(e) => setPitchModSemis(parseInt(e.target.value))}
                        className="w-full accent-emerald-500 h-1.5 bg-white/10 rounded-lg appearance-none cursor-pointer"
                      />
                    </div>
                    ) : (
                    <div className="space-y-3">
                      <div className="flex justify-between items-baseline">
                        <span className="text-[10px] text-white/80 uppercase font-black tracking-widest">Freq Mod</span>
                        <span className="font-mono text-[10px] font-black text-emerald-400">{Math.round(freqMod)}Hz</span>
                      </div>
                      <input aria-label="Frequency mod in hertz" 
                        type="range" 
                        min="0" 
                        max="1000" 
                        value={freqMod} 
                        onChange={(e) => setFreqMod(parseInt(e.target.value))}
                        className="w-full accent-emerald-500 h-1.5 bg-white/10 rounded-lg appearance-none cursor-pointer" 
                      />
                    </div>
                    )}
                    {/* Amplitude / Modulation */}
                    <div className="space-y-4">
                      <div className="flex justify-between items-baseline">
                        <span className="text-[10px] text-white/80 uppercase font-black tracking-widest">Amp Mod</span>
                        <span className="font-mono text-[11px] font-black text-emerald-400">{Math.round(ampMod * 10) / 10}x</span>
                      </div>
                      <input aria-label="Amp mod" 
                        type="range" 
                        min="0" 
                        max="5" 
                        step="0.1"
                        value={ampMod} 
                        onChange={(e) => setAmpMod(parseFloat(e.target.value))}
                        className="w-full accent-emerald-500 h-1.5 bg-white/20 rounded-lg appearance-none cursor-pointer" 
                      />
                    </div>
                    <div className="space-y-4">
                      <div className="flex justify-between items-baseline">
                        <span className="text-[10px] text-white/60 uppercase font-black tracking-widest">Cutoff Mod</span>
                        <span className="font-mono text-[11px] font-black text-white">{Math.round(cutoffMod)}Hz</span>
                      </div>
                      <input aria-label="Cutoff mod in hertz" 
                        type="range" 
                        min="0" 
                        max="10000" 
                        step="100"
                        value={cutoffMod} 
                        onChange={(e) => setCutoffMod(parseInt(e.target.value))}
                        className="w-full accent-emerald-500 h-1.5 bg-white/20 rounded-lg appearance-none cursor-pointer" 
                      />
                    </div>
                    <div className="space-y-4">
                      <div className="flex justify-between items-baseline">
                        <span className="text-[10px] text-white/60 uppercase font-black tracking-widest">Q Mod</span>
                        <span className="font-mono text-[11px] font-black text-white">{Math.round(qMod)}</span>
                      </div>
                      <input aria-label="Q mod" 
                        type="range" 
                        min="0" 
                        max="50"
                        step="1"
                        value={qMod} 
                        onChange={(e) => setQMod(parseFloat(e.target.value))}
                        className="w-full accent-emerald-500 h-1.5 bg-white/20 rounded-lg appearance-none cursor-pointer" 
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 @sm:grid-cols-2 gap-8 pt-8 border-t border-white/10">
                    <div className="space-y-4">
                      <div className="flex justify-between items-baseline">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] text-white/60 uppercase font-black tracking-widest">Temporal Speed</span>
                          <button aria-label={`Sync scan speed to the tempo: ${isScanSpeedSynced ? 'Synced' : 'Free'}`} aria-pressed={isScanSpeedSynced} 
                            onClick={() => setIsScanSpeedSynced(!isScanSpeedSynced)}
                            className={`px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-tighter transition-all ${isScanSpeedSynced ? 'bg-emerald-500 text-white' : 'bg-white/10 text-white/30'}`}
                          >
                            {isScanSpeedSynced ? 'Synced' : 'Free'}
                          </button>
                        </div>
                        <span className="font-mono text-[11px] font-black text-white">{isScanSpeedSynced ? `${Math.round(scanSpeed * 4) / 4} Bar` : `${Math.round(scanSpeed * 10) / 10}x`}</span>
                      </div>
                      <input aria-label="Scan speed" 
                        type="range" 
                        min={isScanSpeedSynced ? "0.25" : "0.1"} 
                        max={isScanSpeedSynced ? "8" : "5"} 
                        step={isScanSpeedSynced ? "0.25" : "0.1"}
                        value={scanSpeed} 
                        onChange={(e) => setScanSpeed(parseFloat(e.target.value))}
                        className="w-full accent-emerald-500 h-1.5 bg-white/20 rounded-lg appearance-none cursor-pointer" 
                      />
                    </div>
                    <div className="space-y-4">
                      <div className="flex justify-between items-baseline">
                        <span className="text-[10px] text-white/60 uppercase font-black tracking-widest">Scanner Scale</span>
                        <span className="font-mono text-[11px] font-black text-white">{Math.round(scanScale * 10) / 10}x</span>
                      </div>
                      <input aria-label="Scanner scale"
                        type="range"
                        min="0.1"
                        max="3"
                        step="0.1"
                        value={scanScale}
                        onChange={(e) => setScanScale(parseFloat(e.target.value))}
                        className="w-full accent-emerald-500 h-1.5 bg-white/20 rounded-lg appearance-none cursor-pointer"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 @sm:grid-cols-2 gap-8 pt-8 border-t border-white/10">
                    <div className="space-y-4">
                      <div className="flex justify-between items-baseline">
                        <span className="text-[10px] text-white/60 uppercase font-black tracking-widest">Point Size</span>
                        <span className="font-mono text-[11px] font-black text-white">{scanPointSize}px</span>
                      </div>
                      <input aria-label="Point size in pixels"
                        type="range"
                        min="1"
                        max="30"
                        step="1"
                        value={scanPointSize}
                        onChange={(e) => setScanPointSize(parseInt(e.target.value))}
                        className="w-full accent-emerald-500 h-1.5 bg-white/20 rounded-lg appearance-none cursor-pointer"
                      />
                      <p className="text-[10px] text-white/30 mt-1">Larger sizes average more pixels for spatial smoothing</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 @sm:grid-cols-2 gap-8 pt-8 border-t border-white/10">
                    <div className="space-y-4">
                      <div className="flex justify-between items-baseline">
                        <span className="text-[10px] text-white/60 uppercase font-black tracking-widest">Center X</span>
                        <span className="font-mono text-[11px] font-black text-white">{Math.round(scanCenterX * 100)}%</span>
                      </div>
                      <input aria-label="Center X" 
                        type="range" 
                        min="0" 
                        max="1" 
                        step="0.01"
                        value={scanCenterX} 
                        onChange={(e) => setScanCenterX(parseFloat(e.target.value))}
                        className="w-full accent-emerald-500 h-1.5 bg-white/20 rounded-lg appearance-none cursor-pointer" 
                      />
                    </div>
                    <div className="space-y-4">
                      <div className="flex justify-between items-baseline">
                        <span className="text-[10px] text-white/60 uppercase font-black tracking-widest">Center Y</span>
                        <span className="font-mono text-[11px] font-black text-white">{Math.round(scanCenterY * 100)}%</span>
                      </div>
                      <input aria-label="Center Y" 
                        type="range" 
                        min="0" 
                        max="1" 
                        step="0.01"
                        value={scanCenterY} 
                        onChange={(e) => setScanCenterY(parseFloat(e.target.value))}
                        className="w-full accent-emerald-500 h-1.5 bg-white/20 rounded-lg appearance-none cursor-pointer" 
                      />
                    </div>
                  </div>
                </div>
              </section>

              <RackPanel rack={rack} setRack={setRack} compact={isPerformanceMode} />

              <MappingPicker
                active={mappingPreset}
                onPick={(p) => { const next = applyMapping(mappingControls, borrowed, p); setMappingControls(next.controls); setBorrowed(next.borrowed); }}
                onUndo={borrowed ? () => { setMappingControls(ownControls(mappingControls, borrowed)); setBorrowed(null); } : undefined}
              />

              <PitchColourPanel
                pitchMode={pitchMode} setPitchMode={setPitchMode}
                colourMode={colourMode} setColourMode={(m) => { hueStateRef.current.fill(null); setColourMode(m); }}
                isScaleLocked={isScaleLocked} setIsScaleLocked={setIsScaleLocked}
                isSequencerEnabled={isSequencerEnabled}
                rootNoteIndex={rootNoteIndex} setRootNoteIndex={setRootNoteIndex}
                scaleName={scaleName} setScaleName={setScaleName}
                quantizeAmount={quantizeAmount} setQuantizeAmount={setQuantizeAmount}
                glide={glide} setGlide={setGlide}
                baseFreq={baseFreq} freqRange={freqRange} voices={voiceCount}
                compact={isPerformanceMode}
              />

              <VoicesPanel
                count={voiceCount} setCount={(n) => { setVoiceCount(n); setSelectedVoice(v => Math.min(v, n - 1)); }}
                on={voicesOn} setOn={voiceCount === 16 ? setEnabledVoices : (on) => setFewVoicesOn(was => was.map((v, i) => on[i] ?? v))}
                onSelect={setSelectedVoice} byPicture={pitchMode === 'picture'} byRack={rack !== null}
                playOnChange={playOnChange} setPlayOnChange={setPlayOnChange}
                changeAmount={changeAmount} setChangeAmount={setChangeAmount}
              />

              <section className="border-t border-white/10 pt-10">
                <div className="flex items-center justify-between mb-6">
                  <label className="text-[11px] text-white/40 uppercase tracking-[0.3em] font-black">Step Sequencer</label>
                  <button aria-label={`Step sequencer: ${isSequencerEnabled ? 'Enabled' : 'Disabled'}`} aria-pressed={isSequencerEnabled} 
                    onClick={async () => {
                      const nextState = !isSequencerEnabled;
                      setIsSequencerEnabled(nextState);
                      if (nextState && !isPlaying) {
                        await initAudio();
                        setIsPlaying(true);
                      }
                    }}
                    className={`px-4 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest transition-all ${isSequencerEnabled ? 'bg-emerald-500 text-white shadow-lg' : 'bg-white/10 text-white/40 border border-white/10'}`}
                  >
                    {isSequencerEnabled ? 'Enabled' : 'Disabled'}
                  </button>
                </div>
                
                {isSequencerEnabled && (
                  <motion.div 
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    className="space-y-5 overflow-hidden"
                  >
                    <div className="space-y-4">
                      <div className="flex justify-between items-baseline text-[10px] uppercase tracking-[0.2em] text-white/40 font-black mb-2">
                        <span>Tempo (BPM)</span>
                        <span className="font-mono text-white bg-white/10 px-2 py-0.5 rounded">{bpm}</span>
                      </div>
                      <input aria-label="Tempo in BPM" 
                        type="range" 
                        min="40" 
                        max="240" 
                        value={bpm} 
                        onChange={(e) => setBpm(parseInt(e.target.value))}
                        className="w-full accent-emerald-500 h-1.5 bg-white/5 rounded-lg appearance-none cursor-pointer" 
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-6">
                      <div className="space-y-3">
                        <label className="text-[10px] text-white/40 uppercase tracking-widest font-black">Sequence Length</label>
                        <select aria-label="Sequence length" 
                          value={sequenceLength}
                          onChange={(e) => setSequenceLength(parseInt(e.target.value))}
                          className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-[11px] text-white outline-none focus:border-emerald-500/50 font-mono font-black uppercase"
                        >
                          {[16, 32, 64, 128, 256].map(len => (
                            <option key={len} value={len} className="bg-[#0f172a]">{len} Steps</option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-3">
                        <label className="text-[10px] text-white/40 uppercase tracking-widest font-black">Evolution</label>
                        <button aria-label={`Mutation: ${isEvolving ? 'Active' : 'Static'}`} aria-pressed={isEvolving} 
                          onClick={() => setIsEvolving(!isEvolving)}
                          className={`w-full py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all border ${isEvolving ? 'bg-emerald-500 text-white border-emerald-500 shadow-lg' : 'bg-white/5 text-white/40 border-white/10'}`}
                        >
                          {isEvolving ? 'Active' : 'Static'}
                        </button>
                      </div>
                    </div>

                    {isEvolving && (
                      <div className="space-y-4">
                        <div className="flex justify-between items-baseline text-[10px] uppercase tracking-[0.2em] text-white/40 font-black mb-2">
                          <span>Mutation Rate</span>
                          <span className="font-mono text-white bg-white/5 px-2 py-0.5 rounded">{(mutationAmount * 100).toFixed(0)}%</span>
                        </div>
                        <input aria-label="Mutation rate" 
                          type="range" 
                          min="0" 
                          max="1" 
                          step="0.01"
                          value={mutationAmount} 
                          onChange={(e) => setMutationAmount(parseFloat(e.target.value))}
                          className="w-full accent-emerald-500 h-1.5 bg-white/5 rounded-lg appearance-none cursor-pointer" 
                        />
                      </div>
                    )}

                    <div className="space-y-4">
                      <div className="flex justify-between items-baseline text-[10px] uppercase tracking-[0.2em] text-white/40 font-black mb-2">
                        <span>Mouse Influence</span>
                        <span className="font-mono text-white bg-white/5 px-2 py-0.5 rounded">{(mouseInfluence * 100).toFixed(0)}%</span>
                      </div>
                      <input aria-label="Mouse influence" 
                        type="range" 
                        min="0" 
                        max="1" 
                        step="0.01"
                        value={mouseInfluence} 
                        onChange={(e) => setMouseInfluence(parseFloat(e.target.value))}
                        className="w-full accent-emerald-500 h-1.5 bg-white/5 rounded-lg appearance-none cursor-pointer" 
                      />
                    </div>

                  </motion.div>
                )}
              </section>

              <section className="border-t border-white/10 pt-10">
                <label className="text-[11px] text-white/40 uppercase tracking-[0.3em] block mb-6 font-black">Mathematical Path Editor</label>
                <div className="space-y-6">
                  <FormulaField label="X(t, i, n, w, h)" value={formulaX} onChange={setFormulaX} error={formulaXError} />
                  <FormulaField label="Y(t, i, n, w, h)" value={formulaY} onChange={setFormulaY} error={formulaYError} />
                </div>
              </section>


              <section className="border-t border-white/10 pt-10">
                <label className="text-[11px] text-white/60 uppercase tracking-[0.3em] block mb-6 font-black">Voice Activity</label>
                <div className="grid grid-cols-4 @sm:grid-cols-8 gap-3 bg-white/5 p-6 rounded-2xl border border-white/10">
                  {new Array(voiceCount).fill(0).map((_, i) => (
                    <div aria-hidden="true" 
                      key={i}
                      onClick={() => setSelectedVoice(i)}
                      className={`h-3 rounded-full transition-all duration-300 cursor-pointer relative ${selectedVoice === i ? 'ring-2 ring-white ring-offset-2 ring-offset-[#0f172a] shadow-[0_0_15px_rgba(255,255,255,0.3)]' : ''} ${voiceStatesRef.current[i] ? 'bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.4)]' : 'bg-white/10'}`}
                    >
                      {selectedVoice === i && (
                        <motion.div 
                          layoutId="voice-activity-selection-dot"
                          className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-1 h-1 bg-white rounded-full shadow-[0_0_5px_white]"
                        />
                      )}
                    </div>
                  ))}
                </div>
              </section>

              <section className="border-t border-white/10 pt-10">
                <label className="text-[11px] text-white/40 uppercase tracking-[0.3em] block mb-6 font-black">Voice Selection</label>
                <div role="group" aria-label="Voice to edit" className="grid grid-cols-4 @sm:grid-cols-8 gap-2 @sm:gap-1 bg-white/5 p-4 rounded-3xl border border-white/10">
                  {new Array(voiceCount).fill(0).map((_, i) => (
                    <button aria-label={`Voice ${i + 1}`} aria-pressed={selectedVoice === i}
                      key={i}
                      onClick={() => setSelectedVoice(i)}
                      className={`h-10 rounded-xl font-mono text-[10px] transition-all border font-black relative flex items-center justify-center ${selectedVoice === i ? 'bg-emerald-500 text-white border-white ring-2 ring-white/50 scale-105 z-10 shadow-[0_0_20px_rgba(255,255,255,0.3)]' : 'bg-white/5 text-white/40 border-white/10 hover:bg-white/10'}`}
                    >
                      {i + 1}
                      {selectedVoice === i && (
                        <motion.div 
                          layoutId="voice-selection-dot"
                          className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1.5 h-1.5 bg-white rounded-full shadow-[0_0_8px_white]"
                        />
                      )}
                    </button>
                  ))}
                </div>
                <p className="text-[10px] text-white/40 mt-4 text-center uppercase tracking-wider font-black">Select a voice to customize its individual synthesis parameters</p>
              </section>

              <section className="border-t border-white/10 pt-10">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
                  <label className="text-[11px] text-white/40 uppercase tracking-[0.3em] font-black">Voice {selectedVoice + 1} Configuration</label>
                  <div className="flex gap-2">
                    <button aria-label={`Apply voice ${selectedVoice + 1} to all`} 
                      onClick={() => {
                        const newShapes = new Array(SAMPLE_POINTS).fill(voiceWaveShapes[selectedVoice]);
                        const newAdsr = adsr.map(() => ({ ...adsr[selectedVoice] }));
                        const newMappings = voiceMappings.map(() => ({ ...voiceMappings[selectedVoice] }));
                        setVoiceWaveShapes(newShapes);
                        setAdsr(newAdsr);
                        setVoiceMappings(newMappings);
                      }}
                      className="bg-white/5 hover:bg-white/10 text-[10px] text-white/40 uppercase tracking-widest px-3 py-1.5 rounded-lg transition-all font-black border border-white/10"
                    >
                      Apply to All
                    </button>
                    <button aria-label={`Reset voice ${selectedVoice + 1}`} 
                      onClick={() => {
                        const newMappings = [...voiceMappings];
                        newMappings[selectedVoice] = { ...(mappingPreset?.mapping ?? CLASSIC_MAPPING) };
                        const newAdsr = [...adsr];
                        newAdsr[selectedVoice] = { attack: 0.1, decay: 0.2, sustain: 0.5, release: 0.8 };
                        const newShapes = [...voiceWaveShapes];
                        newShapes[selectedVoice] = 'auto';
                        setVoiceMappings(newMappings);
                        setAdsr(newAdsr);
                        setVoiceWaveShapes(newShapes);
                      }}
                      className="bg-white/5 hover:bg-white/10 text-[10px] text-white/40 uppercase tracking-widest px-3 py-1.5 rounded-lg transition-all font-black border border-white/10"
                    >
                      Reset
                    </button>
                  </div>
                </div>

                <div className="space-y-5">
                  {/* Timbre & Envelope Row */}
                  <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
                    {/* Timbre */}
                    <div className="bg-white/5 p-5 rounded-3xl border border-white/10 space-y-5 flex flex-col justify-between">
                      <div className="space-y-4">
                        <span className="text-[10px] text-white/40 uppercase font-black tracking-wider block">Wave Shape</span>
                        <select aria-label="Wave shape" 
                          value={voiceWaveShapes[selectedVoice]}
                          onChange={(e) => {
                            const newShapes = [...voiceWaveShapes];
                            newShapes[selectedVoice] = e.target.value as WaveOption;
                            setVoiceWaveShapes(newShapes);
                          }}
                          className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-[10px] uppercase font-black outline-none focus:border-emerald-500/50 text-white tracking-wider appearance-none cursor-pointer"
                        >
                          <option value="auto">Auto (Hue)</option>
                          <optgroup label="Standard">
                            <option value="sine">Sine</option>
                            <option value="square">Square</option>
                            <option value="sawtooth">Sawtooth</option>
                            <option value="triangle">Triangle</option>
                          </optgroup>
                          <optgroup label="Wave Tables">
                            {Object.keys(WAVE_TABLES).map(name => (
                              <option key={name} value={name}>{name}</option>
                            ))}
                          </optgroup>
                        </select>
                      </div>

                      <div className="pt-8 border-t border-white/10">
                        <div className="flex justify-between items-baseline mb-4">
                          <span className="text-[10px] text-white/40 uppercase tracking-[0.2em] font-black">Trigger Threshold</span>
                          <span className="font-mono text-[10px] font-black text-white bg-white/5 px-2 py-0.5 rounded">{Math.round(triggerThreshold * 100)}%</span>
                        </div>
                        <input aria-label="Trigger threshold" 
                          type="range" 
                          min="0" 
                          max="0.5" 
                          step="0.01"
                          value={triggerThreshold} 
                          onChange={(e) => setTriggerThreshold(parseFloat(e.target.value))}
                          className="w-full accent-emerald-500 h-1.5 bg-white/10 rounded-lg appearance-none cursor-pointer" 
                        />
                      </div>
                    </div>

                    {/* Envelope */}
                    <div className="bg-white/5 p-5 @sm:p-8 rounded-3xl border border-white/10 space-y-6">
                      <div className="h-20 w-full bg-[#020617] rounded-2xl border border-white/10 relative overflow-hidden shadow-inner">
                        <svg className="w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none">
                          <path 
                            d={`M 0 100 
                               L ${adsr[selectedVoice].attack * 20} 10 
                               L ${adsr[selectedVoice].attack * 20 + adsr[selectedVoice].decay * 20} ${100 - adsr[selectedVoice].sustain * 90} 
                               L ${80} ${100 - adsr[selectedVoice].sustain * 90} 
                               L 100 100`}
                            fill="none"
                            stroke="var(--color-emerald-500)"
                            strokeWidth="3"
                            className="transition-all duration-500"
                          />
                        </svg>
                      </div>
                      <div className={`grid gap-x-4 @sm:gap-x-6 gap-y-4 ${isPerformanceMode ? 'grid-cols-1' : 'grid-cols-2'}`}>
                        {(['attack', 'decay', 'sustain', 'release'] as const).map((param) => (
                          <div key={param}>
                            <div className="flex justify-between items-baseline mb-1.5">
                              <span className="text-[10px] @sm:text-[10px] text-white/40 uppercase font-mono font-black tracking-[0.2em]">{param}</span>
                              <span className="text-[10px] @sm:text-[10px] font-mono font-black text-white bg-white/5 px-2 py-0.5 rounded">{Math.round(adsr[selectedVoice][param] * 10) / 10}</span>
                            </div>
                            <input aria-label={`Voice ${param}`} 
                              type="range" 
                              min="0" 
                              max="1" 
                              step="0.01"
                              value={adsr[selectedVoice][param]} 
                              onChange={(e) => {
                                const newAdsr = [...adsr];
                                newAdsr[selectedVoice] = { ...newAdsr[selectedVoice], [param]: parseFloat(e.target.value) };
                                setAdsr(newAdsr);
                              }}
                              className="w-full h-1 bg-white/10 rounded-lg appearance-none cursor-pointer accent-emerald-500" 
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Modular Mapping */}
                  <div className="bg-white/5 p-8 rounded-3xl border border-white/10">
                    <label className="text-[10px] text-white/40 uppercase tracking-wider block mb-4 font-black">Modular Mapping</label>
                    <div className="grid grid-cols-1 @sm:grid-cols-2 gap-x-6 gap-y-6">
                      {(['frequency', 'amplitude', 'cutoff', 'q', 'pan', 'attack', 'decay', 'sustain', 'release'] as SoundParam[]).map((param) => (
                        <div key={param} className="flex flex-col gap-3">
                          <span className="text-[10px] text-white/40 uppercase font-black tracking-wider">{param}</span>
                          <select aria-label={`What sets ${param}`} 
                            value={voiceMappings[selectedVoice][param]}
                            onChange={(e) => {
                              const newMappings = [...voiceMappings];
                              newMappings[selectedVoice] = {
                                ...newMappings[selectedVoice],
                                [param]: e.target.value as ImageTrait
                              };
                              setVoiceMappings(newMappings);
                            }}
                            className="bg-white/5 border border-white/10 rounded-xl px-3 py-2.5 text-[10px] uppercase font-black outline-none focus:border-emerald-500/50 text-white tracking-wider w-full appearance-none cursor-pointer"
                          >
                            <option value="brightness">Brightness</option>
                            <option value="hue">Hue</option>
                            <option value="saturation">Saturation</option>
                            <option value="lightness">Lightness</option>
                            <option value="x">X Position</option>
                            <option value="height">Height (up)</option>
                            <option value="y">Y Position (down)</option>
                          </select>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </section>

              <section className="border-t border-white/10 pt-10">
                <label className="text-[11px] text-white/40 uppercase tracking-[0.3em] block mb-4 font-black">Effects Chain</label>

                <div className="grid grid-cols-1 gap-8">
                  {/* Character Module */}
                  <div className="bg-white/5 p-6 rounded-3xl border border-white/10 space-y-6">
                    <div className="flex items-center gap-3 mb-2">
                      <div className="w-8 h-8 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-500">
                        <Zap size={16} strokeWidth={3} />
                      </div>
                      <div>
                        <h3 className="text-[11px] font-black uppercase tracking-widest text-white leading-none mb-1">Character</h3>
                        <p className="text-[10px] text-white/40 uppercase tracking-tighter font-bold leading-none">Drive & Saturation</p>
                      </div>
                    </div>

                    <div role="group" aria-label="Character effect" className="grid grid-cols-3 gap-2">
                      {CHARACTER_EFFECTS.map((eff) => (
                        <button aria-pressed={characterEffect === eff.id}
                          key={eff.id}
                          onClick={() => { pickEffect(characterEffect, eff.id, setCharacterEffect, setCharacterParams); trackEffectChange('main', 'character', eff.id); }}
                          className={`px-2 py-3 rounded-xl text-[10px] font-black uppercase tracking-tighter transition-all border ${
                            characterEffect === eff.id
                              ? 'bg-emerald-500 text-white border-emerald-500 shadow-lg shadow-emerald-500/20'
                              : 'bg-white/5 text-white/40 border-transparent hover:border-white/10'
                          }`}
                        >
                          {eff.name}
                        </button>
                      ))}
                    </div>

                    {characterEffect !== 'none' && (EFFECT_PARAMS[characterEffect] || []).map(paramDef => (
                      <div key={paramDef.id} className="space-y-2">
                        <div className="flex justify-between items-baseline">
                          <span className="text-[10px] text-white/40 uppercase font-black tracking-widest">{paramDef.label}</span>
                          <span className="font-mono text-[10px] font-black text-white">{Math.round((characterParams[paramDef.id] ?? paramDef.default) * 100)}%</span>
                        </div>
                        <input aria-label={`Character: ${paramDef.label}`}
                          type="range" min={paramDef.min ?? 0} max={paramDef.max ?? 1} step={paramDef.step ?? 0.01}
                          value={characterParams[paramDef.id] ?? paramDef.default}
                          onChange={(e) => setCharacterParams(prev => ({ ...prev, [paramDef.id]: parseFloat(e.target.value) }))}
                          className="w-full accent-emerald-500 h-1 bg-white/10 rounded-lg appearance-none cursor-pointer"
                        />
                      </div>
                    ))}
                  </div>

                  {/* Movement Module */}
                  <div className="bg-white/5 p-6 rounded-3xl border border-white/10 space-y-6">
                    <div className="flex items-center gap-3 mb-2">
                      <div className="w-8 h-8 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-500">
                        <Wind size={16} strokeWidth={3} />
                      </div>
                      <div>
                        <h3 className="text-[11px] font-black uppercase tracking-widest text-white leading-none mb-1">Movement</h3>
                        <p className="text-[10px] text-white/40 uppercase tracking-tighter font-bold leading-none">Modulation & Warp</p>
                      </div>
                    </div>

                    <div role="group" aria-label="Movement effect" className="grid grid-cols-3 gap-2">
                      {MOVEMENT_EFFECTS.map((eff) => (
                        <button aria-pressed={movementEffect === eff.id}
                          key={eff.id}
                          onClick={() => { pickEffect(movementEffect, eff.id, setMovementEffect, setMovementParams); trackEffectChange('main', 'movement', eff.id); }}
                          className={`px-2 py-3 rounded-xl text-[10px] font-black uppercase tracking-tighter transition-all border ${
                            movementEffect === eff.id
                              ? 'bg-emerald-500 text-white border-emerald-500 shadow-lg shadow-emerald-500/20'
                              : 'bg-white/5 text-white/40 border-transparent hover:border-white/10'
                          }`}
                        >
                          {eff.name}
                        </button>
                      ))}
                    </div>

                    {movementEffect !== 'none' && (EFFECT_PARAMS[movementEffect] || []).map(paramDef => (
                      <div key={paramDef.id} className="space-y-2">
                        <div className="flex justify-between items-baseline">
                          <span className="text-[10px] text-white/40 uppercase font-black tracking-widest">{paramDef.label}</span>
                          <span className="font-mono text-[10px] font-black text-white">{Math.round((movementParams[paramDef.id] ?? paramDef.default) * 100)}%</span>
                        </div>
                        <input aria-label={`Movement: ${paramDef.label}`}
                          type="range" min={paramDef.min ?? 0} max={paramDef.max ?? 1} step={paramDef.step ?? 0.01}
                          value={movementParams[paramDef.id] ?? paramDef.default}
                          onChange={(e) => setMovementParams(prev => ({ ...prev, [paramDef.id]: parseFloat(e.target.value) }))}
                          className="w-full accent-emerald-500 h-1 bg-white/10 rounded-lg appearance-none cursor-pointer"
                        />
                      </div>
                    ))}
                  </div>

                  {/* Diffusion Module */}
                  <div className="bg-white/5 p-6 rounded-3xl border border-white/10 space-y-6">
                    <div className="flex items-center gap-3 mb-2">
                      <div className="w-8 h-8 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-500">
                        <Cloud size={16} strokeWidth={3} />
                      </div>
                      <div>
                        <h3 className="text-[11px] font-black uppercase tracking-widest text-white leading-none mb-1">Diffusion</h3>
                        <p className="text-[10px] text-white/40 uppercase tracking-tighter font-bold leading-none">Time & Space</p>
                      </div>
                    </div>

                    <div role="group" aria-label="Diffusion effect" className="grid grid-cols-3 gap-2">
                      {DIFFUSION_EFFECTS.map((eff) => (
                        <button aria-pressed={diffusionEffect === eff.id}
                          key={eff.id}
                          onClick={() => { pickEffect(diffusionEffect, eff.id, setDiffusionEffect, setDiffusionParams); trackEffectChange('main', 'diffusion', eff.id); }}
                          className={`px-2 py-3 rounded-xl text-[10px] font-black uppercase tracking-tighter transition-all border ${
                            diffusionEffect === eff.id
                              ? 'bg-emerald-500 text-white border-emerald-500 shadow-lg shadow-emerald-500/20'
                              : 'bg-white/5 text-white/40 border-transparent hover:border-white/10'
                          }`}
                        >
                          {eff.name}
                        </button>
                      ))}
                    </div>

                    {diffusionEffect !== 'none' && (EFFECT_PARAMS[diffusionEffect] || []).map(paramDef => (
                      <div key={paramDef.id} className="space-y-2">
                        <div className="flex justify-between items-baseline">
                          <span className="text-[10px] text-white/40 uppercase font-black tracking-widest">{paramDef.label}</span>
                          <span className="font-mono text-[10px] font-black text-white">{Math.round((diffusionParams[paramDef.id] ?? paramDef.default) * 100)}%</span>
                        </div>
                        <input aria-label={`Diffusion: ${paramDef.label}`}
                          type="range" min={paramDef.min ?? 0} max={paramDef.max ?? 1} step={paramDef.step ?? 0.01}
                          value={diffusionParams[paramDef.id] ?? paramDef.default}
                          onChange={(e) => setDiffusionParams(prev => ({ ...prev, [paramDef.id]: parseFloat(e.target.value) }))}
                          className="w-full accent-emerald-500 h-1 bg-white/10 rounded-lg appearance-none cursor-pointer"
                        />
                      </div>
                    ))}
                  </div>

                  {/* Texture Module */}
                  <div className="bg-white/5 p-6 rounded-3xl border border-white/10 space-y-6">
                    <div className="flex items-center gap-3 mb-2">
                      <div className="w-8 h-8 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-500">
                        <Layers size={16} strokeWidth={3} />
                      </div>
                      <div>
                        <h3 className="text-[11px] font-black uppercase tracking-widest text-white leading-none mb-1">Texture</h3>
                        <p className="text-[10px] text-white/40 uppercase tracking-tighter font-bold leading-none">Filter & Grit</p>
                      </div>
                    </div>

                    <div role="group" aria-label="Texture effect" className="grid grid-cols-3 gap-2">
                      {TEXTURE_EFFECTS.map((eff) => (
                        <button aria-pressed={textureEffect === eff.id}
                          key={eff.id}
                          onClick={() => { pickEffect(textureEffect, eff.id, setTextureEffect, setTextureParams); trackEffectChange('main', 'texture', eff.id); }}
                          className={`px-2 py-3 rounded-xl text-[10px] font-black uppercase tracking-tighter transition-all border ${
                            textureEffect === eff.id
                              ? 'bg-emerald-500 text-white border-emerald-500 shadow-lg shadow-emerald-500/20'
                              : 'bg-white/5 text-white/40 border-transparent hover:border-white/10'
                          }`}
                        >
                          {eff.name}
                        </button>
                      ))}
                    </div>

                    {textureEffect !== 'none' && (EFFECT_PARAMS[textureEffect] || []).map(paramDef => (
                      <div key={paramDef.id} className="space-y-2">
                        <div className="flex justify-between items-baseline">
                          <span className="text-[10px] text-white/40 uppercase font-black tracking-widest">{paramDef.label}</span>
                          <span className="font-mono text-[10px] font-black text-white">{Math.round((textureParams[paramDef.id] ?? paramDef.default) * 100)}%</span>
                        </div>
                        <input aria-label={`Texture: ${paramDef.label}`}
                          type="range" min={paramDef.min ?? 0} max={paramDef.max ?? 1} step={paramDef.step ?? 0.01}
                          value={textureParams[paramDef.id] ?? paramDef.default}
                          onChange={(e) => setTextureParams(prev => ({ ...prev, [paramDef.id]: parseFloat(e.target.value) }))}
                          className="w-full accent-emerald-500 h-1 bg-white/10 rounded-lg appearance-none cursor-pointer"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </section>

              <section className="pt-10 border-t border-white/10 pb-20">
              </section>
              <section className="pt-10 border-t border-white/10 space-y-6">

                <button
                  onClick={resetToDefaults}
                  className="w-full py-5 bg-white/5 hover:bg-white/10 text-white/20 hover:text-red-500 text-[10px] uppercase tracking-[0.4em] font-black rounded-2xl transition-all border border-white/10 hover:border-red-500/20"
                >
                  Reset Optical Synth to Defaults
                </button>

                <button
                  onClick={async () => {
                    // Clear all caches and service workers, then hard reload
                    if ('caches' in window) {
                      const names = await caches.keys();
                      await Promise.all(names.map(name => caches.delete(name)));
                    }
                    if ('serviceWorker' in navigator) {
                      const registrations = await navigator.serviceWorker.getRegistrations();
                      await Promise.all(registrations.map(r => r.unregister()));
                    }
                    window.location.reload();
                  }}
                  className="w-full py-5 bg-white/5 hover:bg-white/10 text-white/20 hover:text-emerald-400 text-[10px] uppercase tracking-[0.4em] font-black rounded-2xl transition-all border border-white/10 hover:border-emerald-500/20 flex items-center justify-center gap-3"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Check for Updates
                </button>
              </section>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      </div>
    </div>
  );
}

