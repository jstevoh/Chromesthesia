import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { createAudioContext, resumeNow, runState, sessionType } from '../audio/audioSession';
import { explainSilence, meterOutput, playTestTone, silentModeText, type SoundReading } from '../audio/soundCheck';

type Props = {
  context: () => AudioContext | null;
  /** What the app sends to the speakers, once there is a context. */
  output: () => AudioNode | null;
  playing: boolean;
  muted: boolean;
  volume: number;
  onClose: () => void;
};

const READ_MS = 150;
/** Reads in the peak shown: two seconds, so that a gap between notes isn't called silence. */
const HOLD = 14;

/** Which build this is, for a screenshot: the name Vite gave the main script. */
const build = () => document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src.match(/-([\w-]+)\.js/)?.[1] ?? 'dev';

/** The "No sound?" card (roadmap 1.62): why the app is silent, and the figures behind it. */
export function SoundCheck({ context, output, playing, muted, volume, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const ownContext = useRef<AudioContext | null>(null);
  const read = useRef({ context, output });
  read.current = { context, output };
  const [live, setLive] = useState<Pick<SoundReading, 'state' | 'moving' | 'peakDb'> | null>(null);

  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => () => { void ownContext.current?.close(); }, []);

  useEffect(() => {
    let meter: ReturnType<typeof meterOutput> | null = null;
    let peaks: number[] = [], times: number[] = [];
    const id = window.setInterval(() => {
      const ctx = read.current.context(), out = read.current.output();
      if (ctx && out && !meter) meter = meterOutput(ctx, out);
      peaks = [...peaks, meter ? meter.read() : -Infinity].slice(-HOLD);
      times = [...times, ctx?.currentTime ?? 0].slice(-HOLD);
      if (peaks.length < 6) return; // about a second, before it says anything
      setLive({ state: runState(ctx), moving: times[times.length - 1] > times[0], peakDb: Math.max(...peaks) });
    }, READ_MS);
    return () => { window.clearInterval(id); meter?.stop(); };
  }, [playing]);

  const test = () => {
    const ctx = context() ?? (ownContext.current ??= createAudioContext());
    void resumeNow(ctx).then(() => playTestTone(ctx));
  };

  const why = live && explainSilence({ ...live, playing, muted, volume, session: sessionType() });
  const ctx = context();
  const rows = live && [
    ['Playing', playing ? (muted ? 'Yes, muted' : `Yes, volume ${Math.round(volume * 100)}%`) : 'No'],
    ['Browser audio', live.state === 'none' ? 'Not started' : `${live.state}${live.moving ? '' : ', clock stopped'}${ctx ? `, ${ctx.sampleRate / 1000} kHz` : ''}`],
    ['Leaving the app', Number.isNaN(live.peakDb) ? 'Broken (not a number)' : live.peakDb === -Infinity ? 'Silence' : `${live.peakDb.toFixed(0)} dB`],
    ['Silent mode', silentModeText()],
    ['Build', build()],
  ];

  return (
    <dialog
      ref={dialog}
      data-testid="sound-check"
      data-cause={why?.cause}
      aria-label="No sound?"
      onClose={onClose}
      onClick={(e) => { if (e.target === dialog.current) dialog.current?.close(); }}
      className="m-auto w-[calc(100vw-2rem)] max-w-sm p-0 rounded-2xl bg-[#0f172a] text-white border border-white/15 shadow-[0_8px_40px_rgba(0,0,0,0.5)] backdrop:bg-black/60"
    >
      <div className="p-5 space-y-4 text-sm leading-snug">
        <div className="flex items-start justify-between gap-3">
          <div aria-live="polite">
            <h2 className="text-lg font-bold">{why?.title ?? 'Listening…'}</h2>
            <p className="mt-1 text-white/80">{why?.todo ?? 'This takes a second.'}</p>
          </div>
          <button type="button" aria-label="Close" onClick={() => dialog.current?.close()} className="w-11 h-11 -mt-2 -mr-2 shrink-0 flex items-center justify-center rounded-full text-white/70 hover:text-white hover:bg-white/10">
            <X className="w-5 h-5" />
          </button>
        </div>
        <button type="button" onClick={test} className="w-full min-h-11 px-5 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 font-semibold transition-colors">Play a test tone</button>
        {rows && (
          <dl className="space-y-1.5 text-xs">
            {rows.map(([name, value]) => (
              <div key={name} className="flex justify-between gap-4"><dt className="text-white/70">{name}</dt><dd className="text-right">{value}</dd></div>
            ))}
          </dl>
        )}
        <p className="text-xs text-white/70">Still silent? Send a screenshot of this card to whoever looks after the app.</p>
      </div>
    </dialog>
  );
}
