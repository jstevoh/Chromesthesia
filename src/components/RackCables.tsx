// The Rack's cables (PLAN 27, roadmap 1.53): what moves, what it moves, and how far.
import { CABLE_FROM, CABLE_RATE, CABLE_TO, MAX_CABLES, cableHz, isSpace, type Cable, type CableFrom, type CableTo } from '../rack/cables';
import type { RackSettings } from '../rack/settings';
import { RackDial, label } from './RackPanel';

type Cabled = Pick<RackSettings, 'cables' | 'rate'>;
/** `light` is what the brightness of a note comes from here, or null where nothing moves it. */
type Props = Cabled & { of: string; light: string | null;
  /** False in the drone and the sequencer: their echo and reverb hear no single note, so only a random voltage can move them. */
  noteToSpace?: boolean; timbre: string; onChange: (c: Cabled) => void };

const TO: Record<CableTo, string> = { timbre: 'Timbre', tone: 'Tone', decay: 'Decay', body: 'Body', hold: 'Hold', space: 'Space', shimmer: 'Shimmer', echo: 'Echo' };
const select = 'w-full bg-white/5 border border-white/10 rounded-xl px-3 h-12 text-[11px] text-white outline-none focus:border-emerald-500/50 font-mono font-black uppercase';
const button = 'h-12 px-4 rounded-xl border border-white/10 bg-white/5 text-[10px] font-black uppercase tracking-widest text-white/80 hover:text-white';

export default function RackCables({ cables = [], rate = CABLE_RATE, of, light, noteToSpace = true, timbre, onChange }: Props) {
  const from: Record<CableFrom, string | null> = { light, slow: 'Slow random', steps: 'Stepped random', note: 'Note height' };
  const reaches = (f: CableFrom, t: CableTo) => noteToSpace || !isSpace(t) || f === 'slow' || f === 'steps';
  const set = (i: number, c: Partial<Cable>) => onChange({ rate, cables: cables.map((o, k) => {
    if (k !== i) return o;
    const next = { ...o, ...c };
    return reaches(next.from, next.to) ? next : { ...next, to: 'timbre' };
  }) });
  const hz = (v: number) => { const n = cableHz(v); return n < 1 ? `1 in ${(1 / n).toFixed(n < 0.2 ? 0 : 1)} s` : `${n.toFixed(1)} a second`; };
  return (
    <div className="space-y-4" data-testid="rack-cables">
      <div className="flex items-center justify-between gap-3">
        <span className={label}>Cables</span>
        {cables.length < MAX_CABLES && (
          <button className={button} aria-label={`Add cable to ${of}`} onClick={() => onChange({ rate, cables: [...cables, { from: 'slow', to: 'timbre', amount: 0.3 }] })}>Add cable</button>
        )}
      </div>
      {cables.map((c, i) => (
        <div key={i} role="group" aria-label={`${of} cable ${i + 1}`} className="space-y-3 rounded-2xl border border-white/10 p-3">
          <div className="grid grid-cols-1 @sm:grid-cols-2 gap-2">
            <select aria-label="From" className={select} value={c.from} onChange={e => set(i, { from: e.target.value as CableFrom })}>
              {CABLE_FROM.filter(f => from[f] || f === c.from).map(f => <option key={f} value={f} className="bg-[#0f172a]">{from[f] ?? 'Light'}</option>)}
            </select>
            <select aria-label="To" className={select} value={c.to} onChange={e => set(i, { to: e.target.value as CableTo })}>
              {CABLE_TO.filter(t => t === c.to || reaches(c.from, t)).map(t => <option key={t} value={t} className="bg-[#0f172a]">to {t === 'timbre' ? timbre : TO[t]}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 items-end">
            <RackDial prefix={`${of} cable ${i + 1}`} name="Amount" min={-1} value={c.amount} onChange={amount => set(i, { amount })} show={v => `${v > 0 ? '+' : ''}${Math.round(v * 100)}%`} />
            <button className={button} aria-label={`Unplug ${of} cable ${i + 1}`} onClick={() => onChange({ rate, cables: cables.filter((_, k) => k !== i) })}>Unplug</button>
          </div>
        </div>
      ))}
      {cables.some(c => c.from === 'steps' || c.from === 'slow') && (
        <RackDial prefix={`${of} cables`} name="Random speed" value={rate} onChange={r => onChange({ cables, rate: r })} show={hz} />
      )}
    </div>
  );
}
