// The poly sequencer drawer on the right side of the stage.
import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Clock, Cloud, Music, Play, Square, Target, Waves, Wind, Zap } from 'lucide-react';
import { pressByKey } from '../a11y/keys';
import { PanelKeys } from '../a11y/PanelKeys';
import { BrowseButton } from '../browser/PresetBrowser';
import { type Tab } from '../browser/catalogue';
import RackSectionPanel, { RackWaves } from '../components/RackSectionPanel';
import { trackEffectChange } from '../lib/analytics';
import {
  CHARACTER_EFFECTS, MOVEMENT_EFFECTS, DIFFUSION_EFFECTS, TEXTURE_EFFECTS,
  type CharacterEffect, type MovementEffect, type DiffusionEffect, type TextureEffect,
  type EffectParams,
} from '../lib/choices';
import { SCALES } from '../lib/perceptual';
import { StepButton } from '../live/LiveParts';
import type { LiveValue } from '../live/liveValue';
import { SEQUENCES, type SeqVoice, type VoiceWave } from '../presets';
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
  showSequencerModule: boolean;
  isPerformanceMode: boolean;
  getPerfOffset: (moduleIndex: number) => React.CSSProperties;
  setShowSequencerModule: React.Dispatch<React.SetStateAction<boolean>>;
  isDroneSequencerEnabled: boolean;
  setIsDroneSequencerEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  isPlaying: boolean;
  initAudio: () => Promise<void>;
  setIsPlaying: React.Dispatch<React.SetStateAction<boolean>>;
  droneSequencerSyncToGlobal: boolean;
  setDroneSequencerSyncToGlobal: React.Dispatch<React.SetStateAction<boolean>>;
  browse: (tab: Tab) => void;
  activeSequencerPreset: number | null;
  applySequencerPreset: (presetIdx: number) => void;
  droneSequencerVoices: SeqVoice[];
  seqRack: RackDials;
  setSeqRack: React.Dispatch<React.SetStateAction<RackDials>>;
  setDroneSequencerVoices: React.Dispatch<React.SetStateAction<SeqVoice[]>>;
  isSequencerGenerative: boolean;
  setIsSequencerGenerative: React.Dispatch<React.SetStateAction<boolean>>;
  sequencerMutationRate: number;
  setSequencerMutationRate: React.Dispatch<React.SetStateAction<number>>;
  droneSequencerBpm: number;
  setDroneSequencerBpm: React.Dispatch<React.SetStateAction<number>>;
  droneSequencerSwing: number;
  setDroneSequencerSwing: React.Dispatch<React.SetStateAction<number>>;
  scaleName: keyof typeof SCALES;
  rootNoteIndex: number;
  droneSequencerLinkToMatrix: boolean;
  setDroneSequencerLinkToMatrix: React.Dispatch<React.SetStateAction<boolean>>;
  selectedDroneSequencerVoice: number;
  setSelectedDroneSequencerVoice: React.Dispatch<React.SetStateAction<number>>;
  currentDroneStep: LiveValue<number>;
  selectedDroneSequencerStep: number;
  playStep: (vIdx: number, sIdx: number) => void;
  setSelectedDroneSequencerStep: React.Dispatch<React.SetStateAction<number>>;
  NOTES: string[];
  seqCharacterEffect: CharacterEffect;
  pickEffect: <T extends string>(current: string, next: string, setEffect: React.Dispatch<React.SetStateAction<T>>, setParams: (p: EffectParams) => void) => void;
  setSeqCharacterEffect: React.Dispatch<React.SetStateAction<CharacterEffect>>;
  setSeqCharacterParams: React.Dispatch<React.SetStateAction<EffectParams>>;
  EFFECT_PARAMS: Record<string, EffectParamDef[]>;
  seqCharacterParams: EffectParams;
  seqMovementEffect: MovementEffect;
  setSeqMovementEffect: React.Dispatch<React.SetStateAction<MovementEffect>>;
  setSeqMovementParams: React.Dispatch<React.SetStateAction<EffectParams>>;
  seqMovementParams: EffectParams;
  seqDiffusionEffect: DiffusionEffect;
  setSeqDiffusionEffect: React.Dispatch<React.SetStateAction<DiffusionEffect>>;
  setSeqDiffusionParams: React.Dispatch<React.SetStateAction<EffectParams>>;
  seqDiffusionParams: EffectParams;
  seqTextureEffect: TextureEffect;
  setSeqTextureEffect: React.Dispatch<React.SetStateAction<TextureEffect>>;
  setSeqTextureParams: React.Dispatch<React.SetStateAction<EffectParams>>;
  seqTextureParams: EffectParams;
};

export function PolySequencer({
  showSequencerModule,
  isPerformanceMode,
  getPerfOffset,
  setShowSequencerModule,
  isDroneSequencerEnabled,
  setIsDroneSequencerEnabled,
  isPlaying,
  initAudio,
  setIsPlaying,
  droneSequencerSyncToGlobal,
  setDroneSequencerSyncToGlobal,
  browse,
  activeSequencerPreset,
  applySequencerPreset,
  droneSequencerVoices,
  seqRack,
  setSeqRack,
  setDroneSequencerVoices,
  isSequencerGenerative,
  setIsSequencerGenerative,
  sequencerMutationRate,
  setSequencerMutationRate,
  droneSequencerBpm,
  setDroneSequencerBpm,
  droneSequencerSwing,
  setDroneSequencerSwing,
  scaleName,
  rootNoteIndex,
  droneSequencerLinkToMatrix,
  setDroneSequencerLinkToMatrix,
  selectedDroneSequencerVoice,
  setSelectedDroneSequencerVoice,
  currentDroneStep,
  selectedDroneSequencerStep,
  playStep,
  setSelectedDroneSequencerStep,
  NOTES,
  seqCharacterEffect,
  pickEffect,
  setSeqCharacterEffect,
  setSeqCharacterParams,
  EFFECT_PARAMS,
  seqCharacterParams,
  seqMovementEffect,
  setSeqMovementEffect,
  setSeqMovementParams,
  seqMovementParams,
  seqDiffusionEffect,
  setSeqDiffusionEffect,
  setSeqDiffusionParams,
  seqDiffusionParams,
  seqTextureEffect,
  setSeqTextureEffect,
  setSeqTextureParams,
  seqTextureParams,
}: Props) {
  return (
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
              <div className={`flex items-center justify-between ${isPerformanceMode ? 'mb-4' : 'mb-6'}`}>
                <label className="text-[11px] text-white/40 uppercase tracking-[0.3em] block font-black">Presets</label>
                <BrowseButton what="sequences" onClick={() => browse('sequence')} />
              </div>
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
                          <StepButton step={sIdx} playing={currentDroneStep} aria-label={`${v.name} step ${sIdx + 1}`} aria-pressed={active} onClick={pressByKey}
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
                            } ${selectedDroneSequencerVoice === vIdx && selectedDroneSequencerStep === sIdx ? 'border-white ring-2 ring-white/50 scale-110 z-10 shadow-[0_0_15px_rgba(255,255,255,0.3)]' : ''}`}
                          >
                            {selectedDroneSequencerVoice === vIdx && selectedDroneSequencerStep === sIdx && (
                              <motion.div 
                                layoutId="selection-dot"
                                className="absolute -top-1 left-1/2 -translate-x-1/2 w-1.5 h-1.5 bg-white rounded-full shadow-[0_0_8px_white]"
                              />
                            )}
                          </StepButton>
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
              <p className="pointer-coarse:hidden text-[10px] text-white/20 uppercase tracking-widest font-black mt-4 text-center">Shift+Click steps to toggle quickly</p>
            </div>
          </section>
        </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
