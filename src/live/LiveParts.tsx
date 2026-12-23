import type { ComponentProps } from 'react';
import { useLive, type LiveValue } from './liveValue';

// The parts of the screen that move while the app plays. Each redraws itself, not the app.

/** A step of the sequencer's grid, ringed while it is the one heard. */
export function StepButton({ step, playing, className, ...rest }: ComponentProps<'button'> & { step: number; playing: LiveValue<number> }) {
  const lit = useLive(playing, now => now === step);
  return <button className={`${className} ${lit ? 'ring-2 ring-white/40' : ''}`} {...rest} />;
}

/** The colours the points are over, in a row. */
export function SampledColours({ palette }: { palette: LiveValue<string[]> }) {
  const colours = useLive(palette);
  if (!colours.length) {
    return <div className="w-full flex items-center justify-center bg-white/5 text-[10px] text-white/20 uppercase font-black tracking-widest">Sampling Media...</div>;
  }
  return colours.map((c, i) => <div key={i} className="flex-1" style={{ backgroundColor: c }} />);
}

/** Where the video is, on its track. */
export function Playhead({ time, duration }: { time: LiveValue<number>; duration: number }) {
  return (
    <div
      className="absolute h-full w-0.5 bg-white z-10 transition-all duration-100"
      style={{ left: `${(useLive(time) / duration) * 100}%` }}
    />
  );
}

/** How long the recording has run. */
export function RecordingClock({ seconds, format }: { seconds: LiveValue<number>; format: (seconds: number) => string }) {
  return (
    <span className="text-[10px] font-mono font-bold text-red-400 px-1.5 tabular-nums min-w-[36px] text-center">
      {format(useLive(seconds))}
    </span>
  );
}
