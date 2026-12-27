// The footer bar with the guide toggle, random art button, privacy link, and sound check button.
import React from 'react';
import { BookOpen, Sparkles } from 'lucide-react';

type Props = {
  showManual: boolean;
  setShowManual: React.Dispatch<React.SetStateAction<boolean>>;
  handleFeelingLucky: () => Promise<void>;
  isGeneratingArt: boolean;
  setShowSoundCheck: React.Dispatch<React.SetStateAction<boolean>>;
};

export function Footer({
  showManual,
  setShowManual,
  handleFeelingLucky,
  isGeneratingArt,
  setShowSoundCheck,
}: Props) {
  return (
    <footer
      className="app-footer p-8 flex justify-between items-center text-[10px] text-white/40 uppercase tracking-[0.3em] font-black border-t border-white/10 bg-[#0f172a]/80 backdrop-blur-xl relative"
    >
      <div className="flex items-center gap-8">
        <button aria-expanded={showManual} 
          onClick={() => setShowManual(!showManual)}
          className="flex items-center gap-2 hover:text-white transition-colors group"
        >
          <BookOpen className="w-3 h-3 group-hover:text-synth-accent transition-colors" />
          <span><span className="only-phone">Guide</span><span className="not-phone">Synesthchroming for beginners</span></span>
        </button>
        <div className="flex items-center gap-2">
          <button
            onClick={handleFeelingLucky}
            disabled={isGeneratingArt}
            aria-label={isGeneratingArt ? undefined : "I'm Feeling Lucky"}
            className="flex items-center gap-2 px-4 py-2 rounded-full transition-all group shadow-sm active:scale-95 border border-white/10 hover:shadow-md disabled:opacity-60 disabled:cursor-not-allowed bg-white/5 text-white hover:bg-white/10"
          >
            <Sparkles className={`w-4 h-4 transition-transform ${isGeneratingArt ? 'animate-spin' : 'group-hover:rotate-12'}`} />
            <span className="font-black uppercase tracking-widest text-[10px]">
              {isGeneratingArt ? 'Generating…' : <><span className="not-phone">I'm Feeling </span>Lucky</>}
            </span>
          </button>
        </div>
        <a href="/privacy.html" target="_blank" rel="noopener" className="min-h-11 -my-2 flex items-center hover:text-white transition-colors">Privacy</a>
        <button type="button" aria-haspopup="dialog" onClick={() => setShowSoundCheck(true)} className="min-h-11 -my-2 flex items-center uppercase tracking-[inherit] whitespace-nowrap hover:text-white transition-colors">No sound?</button>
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
  );
}
