// The Rack's controls (PLAN 27): which instrument the scan points play, and its sound.
import RackCables from './RackCables';
import { RACK_DEFAULT, RACK_MODELS, type RackModel, type RackSettings } from '../rack/settings';

type Props = { rack: RackSettings | null; setRack: (r: RackSettings | null) => void; compact?: boolean };
type Dial = { [K in keyof RackSettings]-?: RackSettings[K] extends number ? K : never }[keyof RackSettings];

export const NAMES: Record<RackModel, string> = { fold: 'Fold', ladder: 'Ladder', string: 'String', bell: 'Bell' };
const ABOUT: Record<RackModel, string> = {
  fold: 'A sine folded over on itself, closed by a low pass gate.',
  ladder: 'Two saws and a sub through a warm four-pole filter.',
  string: 'A plucked string. Turn Hold up to bow it.',
  bell: 'Struck bars and metal, tuned modes ringing.',
};
export const TIMBRE: Record<RackModel, string> = { fold: 'Folds', ladder: 'Resonance', string: 'Pick', bell: 'Metal' };

export const label = 'text-[10px] text-white/80 uppercase font-black tracking-widest';
const value = 'font-mono text-[10px] font-black text-emerald-400';
const slider = 'w-full accent-emerald-500 h-1.5 bg-white/10 rounded-lg appearance-none cursor-pointer';

type DialProps = { name: string; value: number; onChange: (v: number) => void; min?: number; max?: number; show?: (v: number) => string; prefix?: string };
export function RackDial({ name, value: v, onChange, min = 0, max = 1, show = v => `${Math.round(v * 100)}%`, prefix = 'Rack' }: DialProps) {
  return (
    <div className="space-y-3">
      <div className="flex justify-between items-baseline"><span className={label}>{name}</span><span className={value}>{show(v)}</span></div>
      <input type="range" aria-label={`${prefix} ${name.toLowerCase()}`} min={min} max={max} step="0.01" value={v}
        onChange={e => onChange(parseFloat(e.target.value))} className={slider} />
    </div>
  );
}
export const ms = (v: number) => `${Math.round(v * 1000)} ms`;

export default function RackPanel({ rack, setRack, compact }: Props) {
  const pick = (m: RackModel | null) => setRack(m && { ...(rack ?? RACK_DEFAULT), model: m });
  const set = <K extends keyof RackSettings>(k: K, v: RackSettings[K]) => rack && setRack({ ...rack, [k]: v });
  const dial = (k: Dial, name: string, min?: number, max?: number, show?: (v: number) => string) =>
    rack && <RackDial name={name} value={rack[k]} onChange={v => set(k, v)} min={min} max={max} show={show} />;
  return (
    <section data-testid="rack" className="border-t border-white/10 pt-10">
      <div className="flex items-center justify-between mb-6">
        <span className="text-[11px] text-white/40 uppercase tracking-[0.3em] font-black">Rack</span>
        <span className="text-[10px] text-white/20 uppercase tracking-widest font-black">Voice</span>
      </div>
      <div className={`bg-white/5 rounded-3xl border border-white/10 ${compact ? 'p-3 space-y-3' : 'p-5 space-y-5'}`}>
        <div role="radiogroup" aria-label="Scanner voice" className="grid grid-cols-3 @sm:grid-cols-5 gap-1 p-1 bg-white/5 border border-white/10 rounded-xl">
          {([null, ...RACK_MODELS] as const).map(m => {
            const on = (rack?.model ?? null) === m;
            return (
              <button key={m ?? 'classic'} role="radio" aria-checked={on} onClick={() => pick(m)}
                className={`h-12 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${on ? 'bg-emerald-500 text-white' : 'text-white/60 hover:text-white'}`}>
                {m ? NAMES[m] : 'Classic'}
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-white/55 leading-relaxed">
          {rack ? `${ABOUT[rack.model]} It has its own envelope and filter, so those of the Classic voice rest.` : 'One oscillator and one filter for each point.'}
        </p>
        {rack && <>
          <div className="grid gap-5 grid-cols-2">
            {dial('timbre', TIMBRE[rack.model])}{dial('tone', 'Tone')}
            {dial('attack', 'Attack')}{dial('decay', 'Decay')}
            {dial('hold', 'Hold')}{dial('body', 'Body')}
            {dial('drift', 'Drift')}{dial('strum', 'Strum')}
          </div>
          <div className="space-y-2">
            <label htmlFor="rack-bed" className={label}>Bed under the lowest points</label>
            <select id="rack-bed" value={rack.bed} onChange={e => set('bed', e.target.value as RackSettings['bed'])}
              className="w-full bg-white/5 border border-white/10 rounded-xl px-4 h-12 text-[11px] text-white outline-none focus:border-emerald-500/50 font-mono font-black uppercase">
              <option value="none" className="bg-[#0f172a]">None</option>
              {RACK_MODELS.map(m => <option key={m} value={m} className="bg-[#0f172a]">{NAMES[m]}</option>)}
            </select>
          </div>
          <div className="grid gap-5 grid-cols-2">
            {dial('space', 'Space')}{dial('size', 'Size')}
            {dial('shimmer', 'Shimmer')}{dial('echo', 'Echo')}
            {dial('echoTime', 'Echo time', 0.05, 1.5, ms)}{dial('echoFeedback', 'Repeats', 0, 0.9)}
            {dial('level', 'Level')}
          </div>
          <RackCables of="Rack" light="Picture light" timbre={TIMBRE[rack.model]} cables={rack.cables} rate={rack.rate} onChange={c => setRack({ ...rack, ...c })} />
        </>}
      </div>
    </section>
  );
}
