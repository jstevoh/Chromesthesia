import { useEffect, useRef, useState, type RefObject } from 'react';
import { canBounce } from './renderOffline';
import type { BounceState } from './useBounce';

const LENGTHS = [
  { seconds: 10, label: '10 s' }, { seconds: 30, label: '30 s' }, { seconds: 60, label: '1 min' },
  { seconds: 120, label: '2 min' }, { seconds: 300, label: '5 min' },
];

type PanelProps = {
  state: BounceState;
  onBounce: (seconds: number) => void;
  isVideo: boolean;
  isRecording: boolean;
};

/** Export WAV, in Recording Settings (PLAN 14e, roadmap 1.42). */
export function BouncePanel({ state, onBounce, isVideo, isRecording }: PanelProps) {
  const [seconds, setSeconds] = useState(30);
  const refusal = !canBounce() ? "Firefox can't do this yet. Record a WAV in Audio mode, or use Chrome, Edge or Safari."
    : isVideo ? 'This works with pictures. For a video or the camera, record a WAV in Audio mode.'
    : isRecording ? 'Stop the recording first.'
    : null;
  return (
    <section aria-labelledby="bounce-title" className="p-3 space-y-3 rounded-xl border border-white/10 bg-white/5">
      <div className="space-y-1">
        <h4 id="bounce-title" className="text-xs font-bold text-white">Export WAV</h4>
        <p className="text-xs text-white/70 leading-relaxed">
          Your sound from its start, made faster than it plays. The same settings make the same sound every time.
        </p>
      </div>
      <div role="group" aria-label="Length" className="grid grid-cols-5 gap-1">
        {LENGTHS.map((l) => (
          <button
            key={l.seconds}
            type="button"
            aria-pressed={l.seconds === seconds}
            onClick={() => setSeconds(l.seconds)}
            className={`py-2 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
              l.seconds === seconds ? 'bg-emerald-700 text-white' : 'bg-white/5 text-white/70 hover:bg-white/10'
            }`}
          >
            {l.label}
          </button>
        ))}
      </div>
      <button
        type="button"
        disabled={refusal !== null || state.status === 'busy'}
        onClick={() => onBounce(seconds)}
        className="w-full py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 disabled:bg-white/10 disabled:text-white/60 text-white text-xs font-bold transition-colors"
      >
        Export {LENGTHS.find((l) => l.seconds === seconds)!.label}
      </button>
      {refusal && <p className="text-xs text-white/70 leading-relaxed">{refusal}</p>}
      {state.status === 'failed' && (
        <p role="alert" className="text-xs text-amber-200 leading-relaxed">The export didn't work. Try a shorter one.</p>
      )}
    </section>
  );
}

type ProgressProps = { state: BounceState; progress: RefObject<number>; onCancel: () => void };

/** Covers the app while it renders: a control moved now would be heard in the file. */
export function BounceProgress({ state, progress, onCancel }: ProgressProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const bar = useRef<HTMLProgressElement>(null);
  const busy = state.status === 'busy';
  useEffect(() => {
    if (!busy) return;
    dialog.current?.showModal();
    let id = 0;
    const draw = () => {
      if (bar.current) bar.current.value = progress.current;
      id = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(id);
  }, [busy, progress]);
  if (!busy) return null;
  return (
    <dialog
      ref={dialog}
      aria-labelledby="bounce-progress"
      onCancel={(e) => { e.preventDefault(); onCancel(); }}
      className="m-auto w-[min(20rem,calc(100vw-2rem))] p-5 rounded-2xl border border-white/10 bg-[#0f172a] text-white shadow-2xl backdrop:bg-black/60"
    >
      <div className="flex flex-col gap-4">
        <p id="bounce-progress" className="text-base font-semibold">Making your WAV</p>
        <progress ref={bar} max={1} aria-labelledby="bounce-progress" className="appearance-none w-full h-2 rounded-full overflow-hidden bg-white/15 [&::-webkit-progress-bar]:bg-white/15 [&::-webkit-progress-value]:bg-emerald-400" />
        <button type="button" onClick={onCancel} className="min-h-11 rounded-lg bg-white/10 hover:bg-white/15 text-sm font-semibold transition-colors">
          Cancel
        </button>
      </div>
    </dialog>
  );
}
