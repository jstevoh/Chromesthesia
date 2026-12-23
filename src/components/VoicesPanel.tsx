import { CHANGE_RANGE } from '../voices/onChange';
import { VOICE_COUNTS, type VoiceCount } from '../voices/voices';

const SAYS: Record<VoiceCount, string> = {
  4: 'Four clear lines, an octave apart, each with its own tone.',
  8: 'Eight parts in their own registers and tones: fuller, and still apart.',
  16: 'All sixteen, close together: one rich wash.',
};

type Props = {
  count: VoiceCount; setCount: (n: VoiceCount) => void;
  /** The voices of this count that are switched on. */
  on: boolean[]; setOn: (on: boolean[]) => void;
  onSelect: (voice: number) => void;
  /** The picture alone sets each point's register, whatever the count. */
  byPicture: boolean;
  /** The Rack plays: its instrument sets the tone. */
  byRack: boolean;
  playOnChange: boolean; setPlayOnChange: (v: boolean) => void;
  changeAmount: number; setChangeAmount: (v: number) => void;
};

/** How many voices play, which of them are on, and whether they wait for a change. */
export default function VoicesPanel(p: Props) {
  const says = p.count === 16 ? SAYS[16]
    : p.byPicture ? `${p.count === 4 ? 'Four' : 'Eight'} points, each with its own tone. The picture sets how high each one plays.`
    : p.byRack ? `${p.count === 4 ? 'Four' : 'Eight'} parts in registers of their own, the lowest one the bass.` : SAYS[p.count];
  return (
    <section data-testid="voices" className="border-t border-white/10 pt-10">
      <h3 className="text-[11px] text-white/40 uppercase tracking-[0.3em] font-black mb-6">Voices</h3>
      <div className="bg-white/5 rounded-3xl border border-white/10 p-3 @sm:p-5 space-y-4">
        <div role="radiogroup" aria-label="Number of voices" className="grid grid-cols-3 gap-2">
          {VOICE_COUNTS.map(n => (
            <button key={n} type="button" role="radio" aria-checked={n === p.count} aria-label={`${n} voices`} onClick={() => p.setCount(n)}
              className={`min-h-11 py-2.5 rounded-xl border text-sm font-semibold transition-colors ${n === p.count ? 'bg-emerald-500 border-emerald-500 text-white' : 'bg-white/5 border-white/10 text-white/80 hover:text-white'}`}>
              {n}
            </button>
          ))}
        </div>
        <p className="text-xs text-white/80 leading-relaxed" aria-live="polite">{says}</p>
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-white/80">Switch voices on and off</span>
          <span className="flex gap-1 -my-2">
            <button type="button" aria-label="All voices on" onClick={() => p.setOn(p.on.map(() => true))} className="min-h-11 px-3 text-xs text-emerald-400 hover:text-white">All</button>
            <button type="button" aria-label="No voices on" onClick={() => p.setOn(p.on.map(() => false))} className="min-h-11 px-3 text-xs text-emerald-400 hover:text-white">None</button>
          </span>
        </div>
        <div role="group" aria-label="Active voices" className="grid grid-cols-4 @sm:grid-cols-8 gap-2">
          {p.on.map((on, i) => (
            <button key={i} type="button" aria-label={`Voice ${i + 1}`} aria-pressed={on}
              onClick={() => { p.setOn(p.on.map((v, k) => (k === i ? !v : v))); p.onSelect(i); }}
              className={`h-11 rounded-xl border text-xs font-semibold transition-colors ${on ? 'bg-emerald-500 border-emerald-500 text-white' : 'bg-white/5 border-white/10 text-white/70 hover:text-white'}`}>
              {i + 1}
            </button>
          ))}
        </div>
        <button type="button" role="switch" aria-checked={p.playOnChange} onClick={() => p.setPlayOnChange(!p.playOnChange)}
          className="w-full min-h-11 flex items-center justify-between gap-3 text-left text-xs text-white/90 hover:text-white">
          Play on change
          <span aria-hidden="true" className={`relative w-9 h-5 shrink-0 rounded-full transition-colors ${p.playOnChange ? 'bg-emerald-500' : 'bg-white/20'}`}>
            <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${p.playOnChange ? 'left-[1.125rem]' : 'left-0.5'}`} />
          </span>
        </button>
        {p.playOnChange && (
          <div className="space-y-3">
            <p className="text-xs text-white/80 leading-relaxed">A voice plays one note when the colour under its point changes by this much, and rests over even colour.</p>
            <div className="flex items-center gap-3">
              <input type="range" aria-label="How much the colour must change" min={CHANGE_RANGE.min} max={CHANGE_RANGE.max} step={0.01}
                value={p.changeAmount} onChange={e => p.setChangeAmount(parseFloat(e.target.value))}
                className="w-full accent-emerald-500 h-1.5 bg-white/20 rounded-lg appearance-none cursor-pointer" />
              <span className="font-mono text-xs text-emerald-400 w-10 text-right">{Math.round(p.changeAmount * 100)}%</span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
