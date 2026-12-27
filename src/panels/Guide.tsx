// The beginner guide drawer below the app stage.
import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { BookOpen, Cpu, Play, Sparkles, X, Zap } from 'lucide-react';
import { PanelKeys } from '../a11y/PanelKeys';
import { InstallRow } from '../pwa/InstallRow';

type Props = {
  showManual: boolean;
  setShowManual: React.Dispatch<React.SetStateAction<boolean>>;
};

export function Guide({ showManual, setShowManual }: Props) {
  return (
    <AnimatePresence>
      {showManual && (
        <motion.div role="region" aria-label="Guide" tabIndex={-1}
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          className="overflow-hidden w-full glass-dark border-t border-white/10"
        >
          <PanelKeys onClose={() => setShowManual(false)} />
          <div className="guide max-w-7xl mx-auto p-8 relative">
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

            <InstallRow />

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
              <div className="glass-dark rounded-3xl p-8 space-y-4 border border-white/5">
                <div className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center">
                  <Play className="w-5 h-5 text-synth-accent" />
                </div>
                <h3 className="text-lg font-black uppercase tracking-tighter text-white">Getting Started</h3>
                <p className="text-xs text-white/70 leading-relaxed font-medium">
                  Load an image, video, or activate your webcam to provide visual input. Press the <strong className="text-white">Play</strong> button to engage the scanning engine. Use the <strong className="text-white">Master Mixer</strong> to balance the levels between the Optical Synth, Drone Unit, and Poly Sequencer.
                </p>
              </div>

              <div className="glass-dark rounded-3xl p-8 space-y-4 border border-white/5">
                <div className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center">
                  <Cpu className="w-5 h-5 text-emerald-400" />
                </div>
                <h3 className="text-lg font-black uppercase tracking-tighter text-white">Core Modules</h3>
                <p className="text-xs text-white/70 leading-relaxed font-medium">
                  <strong className="text-white">Optical Synth</strong>: Translates pixels into 1 to 16 voices (Picture to Sound in the Optical panel picks how: by color or by height). <strong className="text-white">Drone Unit</strong>: Generates evolving atmospheric textures. <strong className="text-white">Poly Sequencer</strong>: Creates rhythmic patterns and melodies synced to the global BPM.
                </p>
              </div>

              <div className="glass-dark rounded-3xl p-8 space-y-4 border border-white/5">
                <div className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center">
                  <Zap className="w-5 h-5 text-yellow-400" />
                </div>
                <h3 className="text-lg font-black uppercase tracking-tighter text-white">Evolution Engine</h3>
                <p className="text-xs text-white/70 leading-relaxed font-medium">
                  Engage the <strong className="text-white">Evolution</strong> controls to add organic mutation to your patches. When <strong className="text-white">Link All Evolution</strong> is active, all modules synchronize their generative behavior to the Visuals Evolution settings for a cohesive sonic journey.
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
  );
}
