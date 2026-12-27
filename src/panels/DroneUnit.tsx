// The drone unit drawer on the right side of the stage.
import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Cloud, Layers, Play, Square, Waves, Wind, Zap } from 'lucide-react';
import { PanelKeys } from '../a11y/PanelKeys';
import { lfoDepth, LFO_RANGES, type LfoTarget } from '../audio/headroom';
import { BrowseButton } from '../browser/PresetBrowser';
import { type Tab } from '../browser/catalogue';
import RackSectionPanel, { RackWaves } from '../components/RackSectionPanel';
import { trackEffectChange } from '../lib/analytics';
import {
  CHARACTER_EFFECTS, MOVEMENT_EFFECTS, DIFFUSION_EFFECTS, TEXTURE_EFFECTS,
  type CharacterEffect, type MovementEffect, type DiffusionEffect, type TextureEffect,
  type EffectParams,
} from '../lib/choices';
import { DRONES, type DroneVoice, type VoiceWave } from '../presets';
import { type RackDials } from '../rack/bank';

type EffectParamDef = {
  id: string;
  label: string;
  default: number;
  min?: number;
  max?: number;
  step?: number;
};

type Props = {
  showDroneModule: boolean;
  isPerformanceMode: boolean;
  getPerfOffset: (moduleIndex: number) => React.CSSProperties;
  setShowDroneModule: React.Dispatch<React.SetStateAction<boolean>>;
  isDroneEnabled: boolean;
  setIsDroneEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  setIsDroneSequencerEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  isPlaying: boolean;
  initAudio: () => Promise<void>;
  setIsPlaying: React.Dispatch<React.SetStateAction<boolean>>;
  droneFilterCutoff: number;
  setDroneFilterCutoff: React.Dispatch<React.SetStateAction<number>>;
  droneFilterResonance: number;
  setDroneFilterResonance: React.Dispatch<React.SetStateAction<number>>;
  droneSpread: number;
  setDroneSpread: React.Dispatch<React.SetStateAction<number>>;
  droneLfoFreq: number;
  setDroneLfoFreq: React.Dispatch<React.SetStateAction<number>>;
  droneLfoTarget: LfoTarget;
  droneLfoAmount: number;
  setDroneLfoAmount: React.Dispatch<React.SetStateAction<number>>;
  setDroneLfoTarget: React.Dispatch<React.SetStateAction<LfoTarget>>;
  droneSaturation: number;
  setDroneSaturation: React.Dispatch<React.SetStateAction<number>>;
  droneReverbSend: number;
  setDroneReverbSend: React.Dispatch<React.SetStateAction<number>>;
  droneSubAmount: number;
  setDroneSubAmount: React.Dispatch<React.SetStateAction<number>>;
  isDroneEvolving: boolean;
  setIsDroneEvolving: React.Dispatch<React.SetStateAction<boolean>>;
  droneEvolutionAmount: number;
  setDroneEvolutionAmount: React.Dispatch<React.SetStateAction<number>>;
  browse: (tab: Tab) => void;
  activeDronePreset: number | null;
  applyDronePreset: (presetIdx: number) => void;
  droneVoices: DroneVoice[];
  droneRack: RackDials;
  setDroneRack: React.Dispatch<React.SetStateAction<RackDials>>;
  setDroneVoices: React.Dispatch<React.SetStateAction<DroneVoice[]>>;
  droneCharacterEffect: CharacterEffect;
  pickEffect: <T extends string>(current: string, next: string, setEffect: React.Dispatch<React.SetStateAction<T>>, setParams: (p: EffectParams) => void) => void;
  setDroneCharacterEffect: React.Dispatch<React.SetStateAction<CharacterEffect>>;
  setDroneCharacterParams: React.Dispatch<React.SetStateAction<EffectParams>>;
  EFFECT_PARAMS: Record<string, EffectParamDef[]>;
  droneCharacterParams: EffectParams;
  droneMovementEffect: MovementEffect;
  setDroneMovementEffect: React.Dispatch<React.SetStateAction<MovementEffect>>;
  setDroneMovementParams: React.Dispatch<React.SetStateAction<EffectParams>>;
  droneMovementParams: EffectParams;
  droneDiffusionEffect: DiffusionEffect;
  setDroneDiffusionEffect: React.Dispatch<React.SetStateAction<DiffusionEffect>>;
  setDroneDiffusionParams: React.Dispatch<React.SetStateAction<EffectParams>>;
  droneDiffusionParams: EffectParams;
  droneTextureEffect: TextureEffect;
  setDroneTextureEffect: React.Dispatch<React.SetStateAction<TextureEffect>>;
  setDroneTextureParams: React.Dispatch<React.SetStateAction<EffectParams>>;
  droneTextureParams: EffectParams;
};

export function DroneUnit({
  showDroneModule,
  isPerformanceMode,
  getPerfOffset,
  setShowDroneModule,
  isDroneEnabled,
  setIsDroneEnabled,
  setIsDroneSequencerEnabled,
  isPlaying,
  initAudio,
  setIsPlaying,
  droneFilterCutoff,
  setDroneFilterCutoff,
  droneFilterResonance,
  setDroneFilterResonance,
  droneSpread,
  setDroneSpread,
  droneLfoFreq,
  setDroneLfoFreq,
  droneLfoTarget,
  droneLfoAmount,
  setDroneLfoAmount,
  setDroneLfoTarget,
  droneSaturation,
  setDroneSaturation,
  droneReverbSend,
  setDroneReverbSend,
  droneSubAmount,
  setDroneSubAmount,
  isDroneEvolving,
  setIsDroneEvolving,
  droneEvolutionAmount,
  setDroneEvolutionAmount,
  browse,
  activeDronePreset,
  applyDronePreset,
  droneVoices,
  droneRack,
  setDroneRack,
  setDroneVoices,
  droneCharacterEffect,
  pickEffect,
  setDroneCharacterEffect,
  setDroneCharacterParams,
  EFFECT_PARAMS,
  droneCharacterParams,
  droneMovementEffect,
  setDroneMovementEffect,
  setDroneMovementParams,
  droneMovementParams,
  droneDiffusionEffect,
  setDroneDiffusionEffect,
  setDroneDiffusionParams,
  droneDiffusionParams,
  droneTextureEffect,
  setDroneTextureEffect,
  setDroneTextureParams,
  droneTextureParams,
}: Props) {
  return (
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
                    <span className="tracking-wide">Drone Saturation</span>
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
              <div className="flex items-center justify-between">
                <label className="text-[11px] text-white/40 uppercase tracking-[0.3em] block font-black">Presets</label>
                <BrowseButton what="drones" onClick={() => browse('drone')} />
              </div>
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
                                newVoices[idx].adsr[param as keyof typeof voice.adsr] = parseFloat(e.target.value);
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
  );
}
