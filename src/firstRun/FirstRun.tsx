import type { ChangeEvent, ReactNode } from 'react';
import { ImagePlus, Play, Sparkles, SquareMousePointer, X } from 'lucide-react';

/** One button over the whole picture, so a tap anywhere on it starts the sound. */
export function TapToPlay({ onPlay }: { onPlay: () => void }) {
  return (
    <button
      type="button"
      data-testid="tap-to-play"
      onClick={onPlay}
      className="group pointer-events-auto absolute inset-0 flex flex-col items-center justify-center gap-5 px-6 cursor-pointer"
    >
      <span className="relative flex">
        <span className="absolute -inset-2.5 rounded-full bg-white/30 motion-safe:animate-pulse" aria-hidden="true" />
        <span className="relative flex items-center gap-3 min-h-16 pl-7 pr-8 rounded-full bg-white text-[#0f172a] text-xl font-bold shadow-[0_8px_40px_rgba(0,0,0,0.45)] transition-transform group-hover:scale-105 group-active:scale-95">
          <Play className="w-6 h-6 fill-current" aria-hidden="true" />
          Tap to play
        </span>
      </span>
      <span className="max-w-xs px-4 py-2 rounded-2xl bg-black/60 text-white text-sm leading-snug text-center">
        Points of light read this picture. The colour under each one is its note.
      </span>
    </button>
  );
}

const ROW = 'flex-1 flex items-center gap-3 min-h-12 px-3 py-2 rounded-xl text-left text-sm leading-snug text-white';
const ACTION = `${ROW} bg-white/10 hover:bg-white/20 transition-colors cursor-pointer focus-within:ring-2 focus-within:ring-white`;

function Icon({ children }: { children: ReactNode }) {
  return <span className="shrink-0 w-8 h-8 rounded-full bg-white/15 flex items-center justify-center [&>svg]:w-4 [&>svg]:h-4" aria-hidden="true">{children}</span>;
}

type HintsProps = {
  onClose: () => void;
  onNoSound: () => void;
  onLucky: () => void;
  /** Called in the tap that opens the file picker, while it can still start the audio. */
  onPick: () => void;
  onFile: (e: ChangeEvent<HTMLInputElement>) => void;
};

/** What to try next, along the bottom of the picture; two of the three do it for you. */
export function FirstHints({ onClose, onNoSound, onLucky, onPick, onFile }: HintsProps) {
  return (
    <section
      aria-label="Things to try"
      data-testid="first-hints"
      data-keep-clear
      className="pointer-events-auto absolute bottom-3 left-3 right-3 mx-auto max-w-4xl p-3 rounded-2xl bg-[#0f172a]/90 border border-white/15 shadow-[0_8px_40px_rgba(0,0,0,0.5)]"
    >
      <div className="flex items-center justify-between pl-1 pb-1">
        <h2 className="text-sm font-bold text-white">You are hearing the picture. Next:</h2>
        <button type="button" aria-haspopup="dialog" onClick={onNoSound} className="ml-auto min-h-11 -mt-2 px-3 shrink-0 text-sm underline underline-offset-2 text-white/80 hover:text-white">No sound?</button>
        <button type="button" onClick={onClose} aria-label="Close the hints" className="w-11 h-11 -mt-2 -mr-2 shrink-0 flex items-center justify-center rounded-full text-white/70 hover:text-white hover:bg-white/10">
          <X className="w-5 h-5" />
        </button>
      </div>
      <div className="flex flex-col md:flex-row gap-2">
        <p className={ROW}><Icon><SquareMousePointer /></Icon>Tap the picture to scan there</p>
        <label className={ACTION}>
          <Icon><ImagePlus /></Icon>Play your own photo or video
          <input type="file" accept="image/*,video/*" className="sr-only" onClick={onPick} onChange={onFile} />
        </label>
        <button type="button" onClick={onLucky} className={ACTION}><Icon><Sparkles /></Icon>Get a new picture and sound</button>
      </div>
    </section>
  );
}
