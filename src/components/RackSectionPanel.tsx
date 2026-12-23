// The Rack in the drone's and the sequencer's panels (PLAN 27): one touch gives all four
// voices an instrument, and its dials. Each voice can still pick its own under its wave.
import { type RackDials } from '../rack/bank';
import { isRackModel } from '../rack/section';
import { RACK_MODELS, type RackModel } from '../rack/settings';
import RackCables from './RackCables';
import { NAMES, TIMBRE, RackDial, ms } from './RackPanel';

/** The Rack's instruments, for a voice's wave menu. */
export function RackWaves() {
  return <optgroup label="Rack">{RACK_MODELS.map(m => <option key={m} value={m}>{NAMES[m]}</option>)}</optgroup>;
}

type Props = {
  of: 'Drone' | 'Sequencer'; waves: string[]; setWave: (w: RackModel | 'sine') => void;
  dials: RackDials; setDials: (d: RackDials) => void; compact?: boolean;
};

export default function RackSectionPanel({ of, waves, setWave, dials, setDials, compact }: Props) {
  const models = waves.filter(isRackModel), all = waves.every(w => w === waves[0]) ? waves[0] : null;
  const dial = (k: Exclude<keyof RackDials, 'cables' | 'rate'>, name: string, min?: number, max?: number, show?: (v: number) => string) =>
    <RackDial prefix={`${of} rack`} name={name} value={dials[k]} onChange={v => setDials({ ...dials, [k]: v })} min={min} max={max} show={show} />;
  const timbre = models.length && models.every(m => m === models[0]) ? TIMBRE[models[0]] : 'Timbre';
  return (
    <section data-testid={`rack-${of.toLowerCase()}`} className="space-y-4">
      <span className="text-[11px] text-white/40 uppercase tracking-[0.3em] block font-black">Rack voices</span>
      <div className={`bg-white/5 rounded-3xl border border-white/10 ${compact ? 'p-3 space-y-3' : 'p-5 space-y-5'}`}>
        <div role="group" aria-label={`Instrument for all ${of.toLowerCase()} voices`} className="grid grid-cols-3 @sm:grid-cols-5 gap-1 p-1 bg-white/5 border border-white/10 rounded-xl">
          {([null, ...RACK_MODELS] as const).map(m => {
            const on = m ? all === m : models.length === 0;
            return (
              <button key={m ?? 'classic'} aria-pressed={on} onClick={() => setWave(m ?? 'sine')}
                className={`h-12 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${on ? 'bg-emerald-500 text-white' : 'text-white/60 hover:text-white'}`}>
                {m ? NAMES[m] : 'Classic'}
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-white/55 leading-relaxed">
          {models.length ? 'These dials shape every voice that plays a Rack instrument.' : 'Give all four voices an instrument from the Rack, or pick one voice by voice in its wave menu.'}
        </p>
        {models.length > 0 && <>
          <div className="grid gap-5 grid-cols-2">
            {dial('timbre', timbre)}{dial('tone', 'Tone')}
            {dial('decay', 'Decay')}{of === 'Sequencer' && dial('hold', 'Hold')}
            {dial('body', 'Body')}{dial('drift', 'Drift')}
            {dial('space', 'Space')}{dial('size', 'Size')}
            {dial('shimmer', 'Shimmer')}{dial('echo', 'Echo')}
            {dial('echoTime', 'Echo time', 0.05, 1.5, ms)}{dial('echoFeedback', 'Repeats', 0, 0.9)}
          </div>
          <RackCables of={`${of} rack`} noteToSpace={false} light={of === 'Sequencer' ? 'Step level' : null} timbre={timbre} cables={dials.cables} rate={dials.rate} onChange={c => setDials({ ...dials, ...c })} />
        </>}
      </div>
    </section>
  );
}
