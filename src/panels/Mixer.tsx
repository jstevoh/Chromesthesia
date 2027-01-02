// The master mixer drawer opened from the top bar.
import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { BookOpen, Layers, Sliders, Sparkles, Volume2, Waves, Zap } from 'lucide-react';
import { PanelKeys } from '../a11y/PanelKeys';
import type { MasterBus } from '../audio/masterBus';
import type { Scanner } from '../audio/scanner';
import HeadroomPanel from '../components/HeadroomPanel';
import MidiPanel from '../components/MidiPanel';
import type { MidiEngine } from '../midi/engine';
import type { DroneVoice, SeqVoice } from '../presets';

type Props = {
  showMixer: boolean;
  isPerformanceMode: boolean;
  getPerfOffset: (moduleIndex: number) => React.CSSProperties;
  setShowMixer: React.Dispatch<React.SetStateAction<boolean>>;
  isPlaying: boolean;
  initAudio: () => Promise<void>;
  setIsPlaying: React.Dispatch<React.SetStateAction<boolean>>;
  autoMix: () => void;
  volume: number;
  setVolume: React.Dispatch<React.SetStateAction<number>>;
  loudnessContour: number;
  setLoudnessContour: React.Dispatch<React.SetStateAction<number>>;
  autoLevel: boolean;
  setAutoLevel: React.Dispatch<React.SetStateAction<boolean>>;
  limiterCeiling: number;
  setLimiterCeiling: React.Dispatch<React.SetStateAction<number>>;
  masterBusRef: React.RefObject<MasterBus | null>;
  audioContextRef: React.RefObject<AudioContext | null>;
  scannerRef: React.RefObject<Scanner | null>;
  masterReverbSend: number;
  setMasterReverbSend: React.Dispatch<React.SetStateAction<number>>;
  masterCompression: number;
  setMasterCompression: React.Dispatch<React.SetStateAction<number>>;
  masterSaturation: number;
  setMasterSaturation: React.Dispatch<React.SetStateAction<number>>;
  masterFilterCutoff: number;
  setMasterFilterCutoff: React.Dispatch<React.SetStateAction<number>>;
  synthMatrixVolume: number;
  setSynthMatrixVolume: React.Dispatch<React.SetStateAction<number>>;
  droneMasterVolume: number;
  setDroneMasterVolume: React.Dispatch<React.SetStateAction<number>>;
  droneSaturation: number;
  setDroneSaturation: React.Dispatch<React.SetStateAction<number>>;
  droneReverbSend: number;
  setDroneReverbSend: React.Dispatch<React.SetStateAction<number>>;
  droneSubAmount: number;
  setDroneSubAmount: React.Dispatch<React.SetStateAction<number>>;
  droneSequencerOverallVolume: number;
  setDroneSequencerOverallVolume: React.Dispatch<React.SetStateAction<number>>;
  isVisualsEvolving: boolean;
  setIsVisualsEvolving: React.Dispatch<React.SetStateAction<boolean>>;
  isEvolutionLinked: boolean;
  setIsEvolutionLinked: React.Dispatch<React.SetStateAction<boolean>>;
  midi: MidiEngine;
  droneVoices: DroneVoice[];
  setDroneVoices: React.Dispatch<React.SetStateAction<DroneVoice[]>>;
  droneSequencerVoices: SeqVoice[];
  droneSequencerMasterVolumes: number[];
  setDroneSequencerMasterVolumes: React.Dispatch<React.SetStateAction<number[]>>;
};

export function Mixer({
  showMixer,
  isPerformanceMode,
  getPerfOffset,
  setShowMixer,
  isPlaying,
  initAudio,
  setIsPlaying,
  autoMix,
  volume,
  setVolume,
  loudnessContour,
  setLoudnessContour,
  autoLevel,
  setAutoLevel,
  limiterCeiling,
  setLimiterCeiling,
  masterBusRef,
  audioContextRef,
  scannerRef,
  masterReverbSend,
  setMasterReverbSend,
  masterCompression,
  setMasterCompression,
  masterSaturation,
  setMasterSaturation,
  masterFilterCutoff,
  setMasterFilterCutoff,
  synthMatrixVolume,
  setSynthMatrixVolume,
  droneMasterVolume,
  setDroneMasterVolume,
  droneSaturation,
  setDroneSaturation,
  droneReverbSend,
  setDroneReverbSend,
  droneSubAmount,
  setDroneSubAmount,
  droneSequencerOverallVolume,
  setDroneSequencerOverallVolume,
  isVisualsEvolving,
  setIsVisualsEvolving,
  isEvolutionLinked,
  setIsEvolutionLinked,
  midi,
  droneVoices,
  setDroneVoices,
  droneSequencerVoices,
  droneSequencerMasterVolumes,
  setDroneSequencerMasterVolumes,
}: Props) {
  return (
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
                readReduction={() => masterBusRef.current && audioContextRef.current?.state === 'running' ? masterBusRef.current.reduction() : null}
                readSounding={() => scannerRef.current?.sounding() ?? 0}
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
  );
}
