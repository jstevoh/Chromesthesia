import { giveAnswer, useAnswer } from './consent';

// The two answers look the same on purpose: neither is the one to press.
const BUTTON = 'flex-1 sm:flex-none min-h-11 px-5 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 text-sm font-semibold text-white transition-colors';

/** Asks once whether visits may be counted, along the bottom of the picture. It holds
 *  nothing up: until it is answered the app plays on and nothing is counted. */
export function ConsentCard() {
  if (useAnswer() !== 'ask') return null;
  return (
    <section
      aria-label="Counting visits"
      data-testid="consent"
      data-keep-clear
      className="pointer-events-auto absolute bottom-3 left-3 right-3 mx-auto max-w-2xl p-3 flex flex-col sm:flex-row sm:items-center gap-3 rounded-2xl bg-[#0f172a]/90 border border-white/15 shadow-[0_8px_40px_rgba(0,0,0,0.5)]"
    >
      <p className="flex-1 px-1 text-sm leading-snug text-white">
        May we count your visit, using Google Analytics? Your pictures and sound never leave this device.{' '}
        <a href="/privacy.html" target="_blank" rel="noopener" className="relative underline underline-offset-2 after:absolute after:-inset-3">Privacy</a>
      </p>
      <div className="flex gap-2">
        <button type="button" onClick={() => giveAnswer('no')} className={BUTTON}>No</button>
        <button type="button" onClick={() => giveAnswer('yes')} className={BUTTON}>Yes</button>
      </div>
    </section>
  );
}
