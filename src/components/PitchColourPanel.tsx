// Pitch & Colour controls for the scanner (PLAN 16 and 17): how the voices are
// spaced, how colour is read, and the scale that snaps the scanner, which now works
// without the step sequencer.
import { bandSemis, type VoiceCount } from '../voices/voices';
import { SCALES, NOTE_NAMES, voiceSpacingSemis, type PitchMode, type ColourMode, type ScaleName } from '../lib/perceptual';

type Props = {
  pitchMode: PitchMode; setPitchMode: (m: PitchMode) => void;
  colourMode: ColourMode; setColourMode: (m: ColourMode) => void;
  isScaleLocked: boolean; setIsScaleLocked: (v: boolean) => void;
  isSequencerEnabled: boolean;
  rootNoteIndex: number; setRootNoteIndex: (v: number) => void;
  scaleName: ScaleName; setScaleName: (v: ScaleName) => void;
  quantizeAmount: number; setQuantizeAmount: (v: number) => void;
  glide: number; setGlide: (v: number) => void;
  baseFreq: number; freqRange: number; voices: VoiceCount;
  compact?: boolean;
};

const label = 'text-[10px] text-white/80 uppercase font-black tracking-widest';
const value = 'font-mono text-[10px] font-black text-emerald-400';
const slider = 'w-full accent-emerald-500 h-1.5 bg-white/10 rounded-lg appearance-none cursor-pointer';
const select = 'w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 min-h-[44px] text-[11px] text-white outline-none focus:border-emerald-500/50 font-mono font-black uppercase';

function Segmented<T extends string>({ value: v, options, onChange, name }: { value: T; options: [T, string][]; onChange: (v: T) => void; name: string }) {
  return (
    <div role="radiogroup" aria-label={name} className={`grid ${options.length > 2 ? 'grid-cols-3' : 'grid-cols-2'} gap-1 p-1 bg-white/5 border border-white/10 rounded-xl`}>
      {options.map(([k, text]) => (
        <button key={k} role="radio" aria-checked={v === k} onClick={() => onChange(k)}
          className={`min-h-[40px] rounded-lg text-[10px] font-black uppercase transition-all ${options.length > 2 ? '' : 'tracking-widest'} ${v === k ? 'bg-emerald-500 text-white' : 'text-white/50 hover:text-white'}`}>
          {text}
        </button>
      ))}
    </div>
  );
}

export default function PitchColourPanel(p: Props) {
  const snapping = p.isScaleLocked || p.isSequencerEnabled;
  const few = p.voices !== 16 && p.pitchMode !== 'picture';
  const spacing = p.voices === 16 ? voiceSpacingSemis(p.voices, p.baseFreq, p.freqRange) : bandSemis(p.voices, p.baseFreq, p.freqRange);
  return (
    <section data-testid="pitch-colour" className="border-t border-white/10 pt-10">
      <div className="flex items-center justify-between mb-6">
        <label className="text-[11px] text-white/40 uppercase tracking-[0.3em] font-black">Pitch &amp; Colour</label>
        <span className="text-[10px] text-white/20 uppercase tracking-widest font-black">Mapping</span>
      </div>
      <div className={`bg-white/5 rounded-3xl border border-white/10 ${p.compact ? 'p-3 space-y-3' : 'p-5 space-y-5'}`}>
        <div className="grid gap-5">
          <div className="space-y-2">
            <div className="flex justify-between items-baseline">
              <span className={label}>Voice Spacing</span>
              <span className={value}>{{ octaves: `${spacing.toFixed(1)} st`, linear: few ? `${spacing.toFixed(1)} st` : 'Hz', picture: 'None' }[p.pitchMode]}</span>
            </div>
            <Segmented name="Voice spacing" value={p.pitchMode} onChange={p.setPitchMode}
              options={[['octaves', 'Semitones'], ['linear', 'Hertz'], ['picture', 'Picture']]} />
            <p className="text-[10px] text-white/40 leading-relaxed">
              {few ? `Each of the ${p.voices} voices keeps to a register of its own.` : {
                octaves: 'Equal steps in the picture are equal steps in the ear.',
                linear: 'Voices are equal hertz apart, wide at the bottom and close at the top.',
                picture: 'Every voice covers the whole range, so the picture alone sets the pitch.',
              }[p.pitchMode]}
            </p>
          </div>
          <div className="space-y-2">
            <div className="flex justify-between items-baseline">
              <span className={label}>Colour Reading</span>
              <span className={value}>{p.colourMode === 'oklab' ? 'OKLab' : 'HSL'}</span>
            </div>
            <Segmented name="Colour reading" value={p.colourMode} onChange={p.setColourMode}
              options={[['oklab', 'Perceptual'], ['hsl', 'Classic']]} />
            <p className="text-[10px] text-white/40 leading-relaxed">
              {p.colourMode === 'oklab'
                ? 'Brightness as the eye sees it. Greys have no hue, so camera noise stays quiet.'
                : 'Classic: brightness is the RGB average and every grey still has a hue.'}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4">
          <div>
            <span className={label}>Snap to Scale</span>
            <p className="text-[10px] text-white/40 mt-1">
              {p.isSequencerEnabled && !p.isScaleLocked ? 'On while the step sequencer runs.' : 'Keeps every voice in key.'}
            </p>
          </div>
          <button role="switch" aria-checked={p.isScaleLocked} aria-label="Snap to scale" onClick={() => p.setIsScaleLocked(!p.isScaleLocked)}
            className={`min-h-[44px] px-5 rounded-full text-[10px] font-black uppercase tracking-widest transition-all ${p.isScaleLocked ? 'bg-emerald-500 text-white' : 'bg-white/10 text-white/40 border border-white/10'}`}>
            {p.isScaleLocked ? 'On' : 'Off'}
          </button>
        </div>

        <div className={`grid grid-cols-1 @sm:grid-cols-[2fr_3fr] gap-4 ${snapping ? '' : 'opacity-50'}`}>
          <div className="space-y-2">
            <label htmlFor="pc-root" className={label}>Root</label>
            <select id="pc-root" value={p.rootNoteIndex} onChange={(e) => p.setRootNoteIndex(parseInt(e.target.value))} className={select}>
              {NOTE_NAMES.map((n, i) => <option key={n} value={i} className="bg-[#0f172a]">{n}</option>)}
            </select>
          </div>
          <div className="space-y-2">
            <label htmlFor="pc-scale" className={label}>Scale</label>
            <select id="pc-scale" value={p.scaleName} onChange={(e) => p.setScaleName(e.target.value as ScaleName)} className={select}>
              {Object.keys(SCALES).map(n => <option key={n} value={n} className="bg-[#0f172a]">{n}</option>)}
            </select>
          </div>
        </div>

        <div className="grid gap-5 @sm:grid-cols-2">
          <div className={`space-y-3 ${snapping ? '' : 'opacity-50'}`}>
            <div className="flex justify-between items-baseline">
              <span className={label}>Snap Strength</span>
              <span className={value}>{Math.round(p.quantizeAmount * 100)}%</span>
            </div>
            <input type="range" aria-label="Snap strength" min="0" max="1" step="0.01" value={p.quantizeAmount}
              onChange={(e) => p.setQuantizeAmount(parseFloat(e.target.value))} className={slider} />
          </div>
          <div className="space-y-3">
            <div className="flex justify-between items-baseline">
              <span className={label}>Glide</span>
              <span className={value}>{Math.round(p.glide * 1000)} ms</span>
            </div>
            <input type="range" aria-label="Glide" min="0.005" max="0.6" step="0.005" value={p.glide}
              onChange={(e) => p.setGlide(parseFloat(e.target.value))} className={slider} />
          </div>
        </div>
      </div>
    </section>
  );
}
