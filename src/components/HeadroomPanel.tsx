// Loudness & Headroom controls (PLAN 6, research S4), in the Mixer under Main Output:
// the equal-loudness contour's depth, Auto Level (the scanner divided by the root of the
// voices sounding), the limiter's ceiling, and a live meter of how hard it is working.
import { useEffect, useState } from 'react';
import { CEILING_RANGE, contourDb, MAX_BOOST_DB } from '../audio/headroom';

type Props = {
  loudnessContour: number; setLoudnessContour: (v: number) => void;
  autoLevel: boolean; setAutoLevel: (v: boolean) => void;
  ceiling: number; setCeiling: (v: number) => void;
  /** dB the limiter is taking off now, or null before the audio starts. */
  readReduction: () => number | null;
  /** Scanner voices sounding now. */
  readSounding: () => number;
  compact?: boolean;
};

const label = 'text-[10px] text-white/80 uppercase font-black tracking-widest';
const value = 'font-mono text-[10px] font-black text-emerald-400';
const slider = 'w-full accent-emerald-500 h-1.5 bg-white/10 rounded-lg appearance-none cursor-pointer';
const hint = 'text-[10px] text-white/40 leading-relaxed';

function boostAt(freq: number, amount: number) {
  return Math.max(-6, Math.min(MAX_BOOST_DB, contourDb(freq) * amount));
}

export default function HeadroomPanel(p: Props) {
  const [gr, setGr] = useState<number | null>(null);
  const [sounding, setSounding] = useState(0);
  const [peakHold, setPeakHold] = useState(0);
  useEffect(() => {
    let hold = 0, holdAge = 0;
    const id = window.setInterval(() => {
      const r = p.readReduction();
      setGr(r);
      setSounding(p.readSounding());
      if (r !== null) {
        if (r >= hold || ++holdAge > 15) { hold = r; holdAge = 0; }
        setPeakHold(hold);
      }
    }, 100);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pct = (db: number) => `${Math.min(100, db / 12 * 100)}%`;
  return (
    <section data-testid="headroom" className={`bg-white/5 border border-white/10 rounded-3xl ${p.compact ? 'p-4 space-y-4' : 'p-6 @sm:p-8 space-y-6'}`}>
      <div className="flex items-center justify-between">
        <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-white/60">Loudness &amp; Headroom</h3>
        <span className="text-[10px] text-white/20 uppercase tracking-widest font-black">Limiter</span>
      </div>

      <div className="space-y-2">
        <div className="flex justify-between items-baseline">
          <span className={label}>Loudness Contour</span>
          <span className={value}>{Math.round(p.loudnessContour * 100)}%</span>
        </div>
        <input type="range" aria-label="Loudness contour" min="0" max="1" step="0.05" value={p.loudnessContour}
          onChange={(e) => p.setLoudnessContour(parseFloat(e.target.value))} className={slider} />
        <p className={hint}>
          {p.loudnessContour > 0
            ? `Low voices are lifted to sound as loud as mid ones: 55 Hz +${boostAt(55, p.loudnessContour).toFixed(0)} dB, 110 Hz +${boostAt(110, p.loudnessContour).toFixed(0)} dB, 3 kHz ${boostAt(3150, p.loudnessContour).toFixed(0)} dB.`
            : 'Flat: every voice at the same level, so low ones sound quieter.'}
        </p>
      </div>

      <div className="flex items-center justify-between gap-4">
        <div>
          <span className={label}>Auto Level</span>
          <p className={`${hint} mt-1`}>
            {p.autoLevel ? `One voice or sixteen, about as loud. ${sounding} sounding now.` : 'Classic: each voice fixed at 2.5/16, so full pictures are loud and lone voices faint.'}
          </p>
        </div>
        <button role="switch" aria-checked={p.autoLevel} aria-label="Auto level" onClick={() => p.setAutoLevel(!p.autoLevel)}
          className={`shrink-0 min-h-[44px] px-5 rounded-full text-[10px] font-black uppercase tracking-widest transition-all ${p.autoLevel ? 'bg-emerald-500 text-white' : 'bg-white/10 text-white/40 border border-white/10'}`}>
          {p.autoLevel ? 'On' : 'Off'}
        </button>
      </div>

      <div className="space-y-2">
        <div className="flex justify-between items-baseline">
          <span className={label}>Ceiling</span>
          <span className={value}>{p.ceiling.toFixed(1)} dB</span>
        </div>
        <input type="range" aria-label="Limiter ceiling" min={CEILING_RANGE.min} max={CEILING_RANGE.max} step="0.1" value={p.ceiling}
          onChange={(e) => p.setCeiling(parseFloat(e.target.value))} className={slider} />
      </div>

      <div className="space-y-2" aria-live="off">
        <div className="flex justify-between items-baseline">
          <span className={label}>Limiting</span>
          <span data-testid="limiting" className={value}>{gr === null ? 'idle' : `${gr.toFixed(1)} dB`}</span>
        </div>
        <div className="relative h-2 rounded-full bg-white/10 overflow-hidden">
          <div className="absolute inset-y-0 left-0 bg-emerald-500 transition-[width] duration-100" style={{ width: gr === null ? '0%' : pct(gr) }} />
          <div className="absolute inset-y-0 w-0.5 bg-white/70" style={{ left: pct(peakHold) }} />
        </div>
        <p className={hint}>Nothing passes the ceiling. A few dB now and then is normal; lots all the time means turn something down.</p>
      </div>
    </section>
  );
}
