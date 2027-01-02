// The optical scanning synth drawer on the right side of the stage.
import React, { type ChangeEvent } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Camera, ChevronDown, Cloud, Layers, RefreshCw, Upload, Wind, Zap } from 'lucide-react';
import { asButton } from '../a11y/keys';
import { PanelKeys } from '../a11y/PanelKeys';
import type { Scanner } from '../audio/scanner';
import { BrowseButton } from '../browser/PresetBrowser';
import type { Tab } from '../browser/catalogue';
import FormulaField from '../components/FormulaField';
import MappingPicker from '../components/MappingPicker';
import PitchColourPanel from '../components/PitchColourPanel';
import RackPanel from '../components/RackPanel';
import VoicesPanel from '../components/VoicesPanel';
import { DemoGallery } from '../demos/DemoGallery';
import type { Demo } from '../demos/demos';
import { trackEffectChange } from '../lib/analytics';
import {
  CHARACTER_EFFECTS, MOVEMENT_EFFECTS, DIFFUSION_EFFECTS, TEXTURE_EFFECTS, WAVE_TABLES,
  type CharacterEffect, type MovementEffect, type DiffusionEffect, type TextureEffect,
  type EffectParams, type WaveOption, type ImageTrait, type SoundParam,
} from '../lib/choices';
import { voiceSpacingSemis, type SCALES, type PitchMode, type ColourMode } from '../lib/perceptual';
import { CLASSIC_MAPPING, applyMapping, ownControls, type Borrowed, type MappingControls, type MappingPreset } from '../mapping/presets';
import YourPatches from '../patch/YourPatches';
import { pictureData, type OpenedPatch } from '../patch/patchFile';
import type { Patch } from '../patch/patchFormat';
import { PATCHES, SCAN_PRESETS } from '../presets';
import type { RackSettings } from '../rack/settings';
import { bandSemis, switchFew, type VoiceCount } from '../voices/voices';

interface EffectParamDef {
  id: string;
  label: string;
  default: number;
  min?: number;
  max?: number;
  step?: number;
}

type Props = {
  showSettings: boolean;
  isPerformanceMode: boolean;
  getPerfOffset: (moduleIndex: number) => React.CSSProperties;
  setShowSettings: React.Dispatch<React.SetStateAction<boolean>>;
  isSynthMatrixEnabled: boolean;
  setIsSynthMatrixEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  browse: (tab: Tab) => void;
  activePatch: number | null;
  applyPatch: (patchIdx: number) => void;
  patchNow: Patch;
  openPatch: (opened: Pick<OpenedPatch, 'patch' | 'picture'>) => void;
  image: string | null;
  videoUrl: string | null;
  isWebcamActive: boolean;
  imageRef: React.RefObject<HTMLImageElement | null>;
  initAudio: () => Promise<void>;
  handleMediaUpload: (e: ChangeEvent<HTMLInputElement>) => void;
  toggleWebcam: () => Promise<void>;
  showDemo: (demo: Demo, url: string) => void;
  shownScan: number;
  setActivePreset: React.Dispatch<React.SetStateAction<number>>;
  setFormulaX: React.Dispatch<React.SetStateAction<string>>;
  setFormulaY: React.Dispatch<React.SetStateAction<string>>;
  setScanTime: React.Dispatch<React.SetStateAction<number>>;
  scanTimeRef: React.RefObject<number>;
  baseFreq: number;
  setBaseFreq: React.Dispatch<React.SetStateAction<number>>;
  freqRange: number;
  voiceCount: VoiceCount;
  pitchMode: PitchMode;
  SAMPLE_POINTS: number;
  setFreqRange: React.Dispatch<React.SetStateAction<number>>;
  pitchModSemis: number;
  setPitchModSemis: React.Dispatch<React.SetStateAction<number>>;
  freqMod: number;
  setFreqMod: React.Dispatch<React.SetStateAction<number>>;
  ampMod: number;
  setAmpMod: React.Dispatch<React.SetStateAction<number>>;
  cutoffMod: number;
  setCutoffMod: React.Dispatch<React.SetStateAction<number>>;
  qMod: number;
  setQMod: React.Dispatch<React.SetStateAction<number>>;
  isScanSpeedSynced: boolean;
  setIsScanSpeedSynced: React.Dispatch<React.SetStateAction<boolean>>;
  scanSpeed: number;
  setScanSpeed: React.Dispatch<React.SetStateAction<number>>;
  scanScale: number;
  setScanScale: React.Dispatch<React.SetStateAction<number>>;
  scanPointSize: number;
  setScanPointSize: React.Dispatch<React.SetStateAction<number>>;
  scanCenterX: number;
  setScanCenterX: React.Dispatch<React.SetStateAction<number>>;
  scanCenterY: number;
  setScanCenterY: React.Dispatch<React.SetStateAction<number>>;
  rack: RackSettings | null;
  setRack: React.Dispatch<React.SetStateAction<RackSettings | null>>;
  mappingPreset: MappingPreset | undefined;
  mappingControls: MappingControls;
  borrowed: Borrowed | null;
  setMappingControls: (c: MappingControls) => void;
  setBorrowed: React.Dispatch<React.SetStateAction<Borrowed | null>>;
  setPitchMode: React.Dispatch<React.SetStateAction<PitchMode>>;
  colourMode: ColourMode;
  scannerRef: React.RefObject<Scanner | null>;
  setColourMode: React.Dispatch<React.SetStateAction<ColourMode>>;
  isScaleLocked: boolean;
  setIsScaleLocked: React.Dispatch<React.SetStateAction<boolean>>;
  isSequencerEnabled: boolean;
  rootNoteIndex: number;
  setRootNoteIndex: React.Dispatch<React.SetStateAction<number>>;
  scaleName: keyof typeof SCALES;
  setScaleName: React.Dispatch<React.SetStateAction<keyof typeof SCALES>>;
  quantizeAmount: number;
  setQuantizeAmount: React.Dispatch<React.SetStateAction<number>>;
  glide: number;
  setGlide: React.Dispatch<React.SetStateAction<number>>;
  setVoiceCount: React.Dispatch<React.SetStateAction<VoiceCount>>;
  setSelectedVoice: React.Dispatch<React.SetStateAction<number>>;
  voicesOn: boolean[];
  setEnabledVoices: React.Dispatch<React.SetStateAction<boolean[]>>;
  setFewVoicesOn: React.Dispatch<React.SetStateAction<boolean[]>>;
  playOnChange: boolean;
  setPlayOnChange: React.Dispatch<React.SetStateAction<boolean>>;
  changeAmount: number;
  setChangeAmount: React.Dispatch<React.SetStateAction<number>>;
  setIsSequencerEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  isPlaying: boolean;
  setIsPlaying: React.Dispatch<React.SetStateAction<boolean>>;
  bpm: number;
  setBpm: React.Dispatch<React.SetStateAction<number>>;
  sequenceLength: number;
  setSequenceLength: React.Dispatch<React.SetStateAction<number>>;
  isEvolving: boolean;
  setIsEvolving: React.Dispatch<React.SetStateAction<boolean>>;
  mutationAmount: number;
  setMutationAmount: React.Dispatch<React.SetStateAction<number>>;
  mouseInfluence: number;
  setMouseInfluence: React.Dispatch<React.SetStateAction<number>>;
  formulaX: string;
  formulaXError: string | null;
  formulaY: string;
  formulaYError: string | null;
  selectedVoice: number;
  voiceWaveShapes: WaveOption[];
  adsr: { attack: number; decay: number; sustain: number; release: number }[];
  voiceMappings: Record<SoundParam, ImageTrait>[];
  setVoiceWaveShapes: React.Dispatch<React.SetStateAction<WaveOption[]>>;
  setAdsr: React.Dispatch<React.SetStateAction<{ attack: number; decay: number; sustain: number; release: number }[]>>;
  setVoiceMappings: React.Dispatch<React.SetStateAction<Record<SoundParam, ImageTrait>[]>>;
  triggerThreshold: number;
  setTriggerThreshold: React.Dispatch<React.SetStateAction<number>>;
  characterEffect: CharacterEffect;
  pickEffect: <T extends CharacterEffect | MovementEffect | DiffusionEffect | TextureEffect>(current: T, next: T, setEffect: (e: T) => void, setParams: (p: EffectParams) => void) => void;
  setCharacterEffect: React.Dispatch<React.SetStateAction<CharacterEffect>>;
  setCharacterParams: React.Dispatch<React.SetStateAction<EffectParams>>;
  EFFECT_PARAMS: Record<string, EffectParamDef[]>;
  characterParams: EffectParams;
  movementEffect: MovementEffect;
  setMovementEffect: React.Dispatch<React.SetStateAction<MovementEffect>>;
  setMovementParams: React.Dispatch<React.SetStateAction<EffectParams>>;
  movementParams: EffectParams;
  diffusionEffect: DiffusionEffect;
  setDiffusionEffect: React.Dispatch<React.SetStateAction<DiffusionEffect>>;
  setDiffusionParams: React.Dispatch<React.SetStateAction<EffectParams>>;
  diffusionParams: EffectParams;
  textureEffect: TextureEffect;
  setTextureEffect: React.Dispatch<React.SetStateAction<TextureEffect>>;
  setTextureParams: React.Dispatch<React.SetStateAction<EffectParams>>;
  textureParams: EffectParams;
  resetToDefaults: () => void;
};

export function OpticalSynth({
  showSettings,
  isPerformanceMode,
  getPerfOffset,
  setShowSettings,
  isSynthMatrixEnabled,
  setIsSynthMatrixEnabled,
  browse,
  activePatch,
  applyPatch,
  patchNow,
  openPatch,
  image,
  videoUrl,
  isWebcamActive,
  imageRef,
  initAudio,
  handleMediaUpload,
  toggleWebcam,
  showDemo,
  shownScan,
  setActivePreset,
  setFormulaX,
  setFormulaY,
  setScanTime,
  scanTimeRef,
  baseFreq,
  setBaseFreq,
  freqRange,
  voiceCount,
  pitchMode,
  SAMPLE_POINTS,
  setFreqRange,
  pitchModSemis,
  setPitchModSemis,
  freqMod,
  setFreqMod,
  ampMod,
  setAmpMod,
  cutoffMod,
  setCutoffMod,
  qMod,
  setQMod,
  isScanSpeedSynced,
  setIsScanSpeedSynced,
  scanSpeed,
  setScanSpeed,
  scanScale,
  setScanScale,
  scanPointSize,
  setScanPointSize,
  scanCenterX,
  setScanCenterX,
  scanCenterY,
  setScanCenterY,
  rack,
  setRack,
  mappingPreset,
  mappingControls,
  borrowed,
  setMappingControls,
  setBorrowed,
  setPitchMode,
  colourMode,
  scannerRef,
  setColourMode,
  isScaleLocked,
  setIsScaleLocked,
  isSequencerEnabled,
  rootNoteIndex,
  setRootNoteIndex,
  scaleName,
  setScaleName,
  quantizeAmount,
  setQuantizeAmount,
  glide,
  setGlide,
  setVoiceCount,
  setSelectedVoice,
  voicesOn,
  setEnabledVoices,
  setFewVoicesOn,
  playOnChange,
  setPlayOnChange,
  changeAmount,
  setChangeAmount,
  setIsSequencerEnabled,
  isPlaying,
  setIsPlaying,
  bpm,
  setBpm,
  sequenceLength,
  setSequenceLength,
  isEvolving,
  setIsEvolving,
  mutationAmount,
  setMutationAmount,
  mouseInfluence,
  setMouseInfluence,
  formulaX,
  formulaXError,
  formulaY,
  formulaYError,
  selectedVoice,
  voiceWaveShapes,
  adsr,
  voiceMappings,
  setVoiceWaveShapes,
  setAdsr,
  setVoiceMappings,
  triggerThreshold,
  setTriggerThreshold,
  characterEffect,
  pickEffect,
  setCharacterEffect,
  setCharacterParams,
  EFFECT_PARAMS,
  characterParams,
  movementEffect,
  setMovementEffect,
  setMovementParams,
  movementParams,
  diffusionEffect,
  setDiffusionEffect,
  setDiffusionParams,
  diffusionParams,
  textureEffect,
  setTextureEffect,
  setTextureParams,
  textureParams,
  resetToDefaults,
}: Props) {
  return (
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
                <BrowseButton what="patches" onClick={() => browse('patch')} />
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
              <DemoGallery onPick={() => { void initAudio(); }} onShow={showDemo} />
            </section>

            {/* Scanning Presets — choose scan pattern */}
            <section>
              <label className={`text-[11px] text-white/40 uppercase tracking-[0.3em] block font-black ${isPerformanceMode ? 'mb-4' : 'mb-6'}`}>Scanning Presets</label>
              <div className="space-y-4">
                <select aria-label="Scanning preset"
                  value={shownScan}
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
                  {shownScan < 0 && <option value={-1} disabled className="bg-[#0f172a]">Custom path</option>}
                  {SCAN_PRESETS.map((preset, idx) => (
                    <option key={preset.name} value={idx} className="bg-[#0f172a]">
                      {preset.name}
                    </option>
                  ))}
                </select>
                {(
                  <div className="p-4 bg-white/5 rounded-xl border border-white/10">
                    <p className="text-[10px] text-white/60 font-black uppercase tracking-widest leading-relaxed">
                      {SCAN_PRESETS[shownScan]?.description ?? 'A path of its own, not one of these. Its formulas are in the path editor below.'}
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
              colourMode={colourMode} setColourMode={(m) => { scannerRef.current?.forgetHues(); setColourMode(m); }}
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
              on={voicesOn} setOn={voiceCount === 16 ? setEnabledVoices : (on) => setFewVoicesOn(was => switchFew(was, on))}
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
                    className={`h-3 rounded-full transition-all duration-300 cursor-pointer relative ${selectedVoice === i ? 'ring-2 ring-white ring-offset-2 ring-offset-[#0f172a] shadow-[0_0_15px_rgba(255,255,255,0.3)]' : ''} ${scannerRef.current?.isOn(i) ? 'bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.4)]' : 'bg-white/10'}`}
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
  );
}
