// The visual engine settings drawer on the right side of the stage.
import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Link2, Palette, Sparkles } from 'lucide-react';
import { PanelKeys } from '../a11y/PanelKeys';
import { BACKGROUND_FILTERS, type BackgroundFilterId } from '../lib/backgroundFilters';
import { VISUAL_PALETTES } from '../lib/palettes';
import { SampledColours } from '../live/LiveParts';
import type { LiveValue } from '../live/liveValue';

type Props = {
  showVisualsModule: boolean;
  setShowVisualsModule: React.Dispatch<React.SetStateAction<boolean>>;
  isPerformanceMode: boolean;
  getPerfOffset: (moduleIndex: number) => React.CSSProperties;
  isVisualsEnabled: boolean;
  setIsVisualsEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  visualColorMode: 'preset' | 'auto';
  setVisualColorMode: React.Dispatch<React.SetStateAction<'preset' | 'auto'>>;
  visualPaletteName: string;
  setVisualPaletteName: React.Dispatch<React.SetStateAction<string>>;
  setVisualPalette: React.Dispatch<React.SetStateAction<string[]>>;
  autoPalette: LiveValue<string[]>;
  isVisualsEvolving: boolean;
  setIsVisualsEvolving: React.Dispatch<React.SetStateAction<boolean>>;
  visualsEvolutionAmount: number;
  setVisualsEvolutionAmount: React.Dispatch<React.SetStateAction<number>>;
  isEvolutionLinked: boolean;
  setIsEvolutionLinked: React.Dispatch<React.SetStateAction<boolean>>;
  visualBackgroundFilter: BackgroundFilterId;
  setVisualBackgroundFilter: React.Dispatch<React.SetStateAction<BackgroundFilterId>>;
};

export function VisualEngine({
  showVisualsModule,
  setShowVisualsModule,
  isPerformanceMode,
  getPerfOffset,
  isVisualsEnabled,
  setIsVisualsEnabled,
  visualColorMode,
  setVisualColorMode,
  visualPaletteName,
  setVisualPaletteName,
  setVisualPalette,
  autoPalette,
  isVisualsEvolving,
  setIsVisualsEvolving,
  visualsEvolutionAmount,
  setVisualsEvolutionAmount,
  isEvolutionLinked,
  setIsEvolutionLinked,
  visualBackgroundFilter,
  setVisualBackgroundFilter,
}: Props) {
  return (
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
                    <SampledColours palette={autoPalette} />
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
  );
}
