import type { LfoTarget } from '../audio/headroom';
import type { WaveOption } from '../lib/choices';
import type { RackDials } from '../rack/bank';
import type { RackModel } from '../rack/settings';

// The preset lists are checked against these, so a misspelt wave or LFO target fails
// the typecheck instead of reaching the player.
export type Adsr = { attack: number, decay: number, sustain: number, release: number };
// A drone or sequencer voice plays an oscillator's wave or one of the Rack's instruments.
export type VoiceWave = WaveOption | RackModel;
export type DroneVoice = { type: VoiceWave, freq: number, volume: number, detune: number, pan: number, adsr: Adsr };
export type SeqVoice = { name: string, type: VoiceWave, steps: boolean[], probability: number[], duration: number[], pitch: number[], volume: number[], adsr: Adsr };
export type SeqPresetVoice = Omit<SeqVoice, 'probability' | 'duration'> & Partial<Pick<SeqVoice, 'probability' | 'duration'>>;
export interface DronePatch {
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
export interface DronePreset {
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
export interface SequencerPreset {
  name: string;
  description: string;
  bpm: number;
  voices: SeqPresetVoice[];
  rack?: RackDials;
}

export interface ScanPreset {
  name: string;
  formulaX: string;
  formulaY: string;
  description: string;
}
