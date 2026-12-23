import { useAnswer } from '../consent/consent';
import { dismissUpdate, useUpdateReady } from './updates';

const BUTTON = 'flex-1 sm:flex-none min-h-11 px-5 rounded-full border text-sm font-semibold text-white transition-colors';

/** Offers the newer version to a page that has been open since before it. The caller hides it
 *  while anything plays or records: a reload would cut the sound off. */
export function UpdateCard() {
  const ready = useUpdateReady(), asking = useAnswer() === 'ask'; // that card has this place first
  if (!ready || asking) return null;
  return (
    <section
      aria-label="New version"
      data-testid="update"
      data-keep-clear
      className="pointer-events-auto absolute bottom-3 left-3 right-3 mx-auto max-w-2xl p-3 flex flex-col sm:flex-row sm:items-center gap-3 rounded-2xl bg-[#0f172a]/90 border border-white/15 shadow-[0_8px_40px_rgba(0,0,0,0.5)]"
    >
      <p role="status" className="flex-1 px-1 text-sm leading-snug text-white">
        A new version is ready. Your sound comes back after the reload; a picture or video of your own needs opening again.
      </p>
      <div className="flex gap-2">
        <button type="button" onClick={dismissUpdate} className={`${BUTTON} bg-white/10 hover:bg-white/20 border-white/20`}>Later</button>
        <button type="button" onClick={() => window.location.reload()} className={`${BUTTON} bg-lit hover:bg-emerald-600 border-transparent`}>Update</button>
      </div>
    </section>
  );
}
