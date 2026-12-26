import { CHANGE_RANGE } from '../voices/onChange';
import { MAX_VOICES, bassVoices, type VoiceCount } from '../voices/voices';

const WORDS = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen'];

/** What this many voices sound like. */
function says(count: VoiceCount, byPicture: boolean, byRack: boolean): string {
  const n = WORDS[count], bass = bassVoices(count);
  if (count === MAX_VOICES) return 'All sixteen, close together: one rich wash.';
  if (count === 1) return byPicture ? 'One point. The picture sets how high it plays.' : 'One point: a single line, on its own.';
  if (byPicture) return `${n} points, each with its own tone. The picture sets how high each one plays.`;
  if (byRack) return `${n} parts in registers of their own, the lowest ${bass > 1 ? WORDS[bass].toLowerCase() : 'one'} the bass.`;
  if (count <= 4) return `${n} clear lines, at least an octave apart, each with its own tone.`;
  if (count <= 8) return `${n} parts in their own registers and tones: fuller, and still apart.`;
  return `${n} parts, each with its own tone, close enough to blend.`;
}

const STEP = 'w-11 h-11 shrink-0 rounded-xl border border-white/10 bg-white/5 text-lg font-semibold text-white/90 hover:text-white disabled:opacity-40 transition-colors';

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
  return (
    <section data-testid="voices" className="border-t border-white/10 pt-10">
      <h3 className="text-[11px] text-white/40 uppercase tracking-[0.3em] font-black mb-6">Voices</h3>
      <div className="bg-white/5 rounded-3xl border border-white/10 p-3 @sm:p-5 space-y-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs text-white/80">Points</span>
            <span className="flex items-center gap-2">
              <button type="button" aria-label="One point fewer" disabled={p.count <= 1} onClick={() => p.setCount(p.count - 1)} className={STEP}>−</button>
              <span aria-hidden="true" className="w-7 text-center font-mono text-lg font-semibold text-emerald-400">{p.count}</span>
              <button type="button" aria-label="One point more" disabled={p.count >= MAX_VOICES} onClick={() => p.setCount(p.count + 1)} className={STEP}>+</button>
            </span>
          </div>
          <input type="range" aria-label="Number of points" min={1} max={MAX_VOICES} step={1}
            value={p.count} onChange={e => p.setCount(parseInt(e.target.value, 10))}
            className="w-full accent-emerald-500 h-1.5 bg-white/20 rounded-lg appearance-none cursor-pointer" />
        </div>
        <p className="text-xs text-white/80 leading-relaxed" aria-live="polite">{says(p.count, p.byPicture, p.byRack)}</p>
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
