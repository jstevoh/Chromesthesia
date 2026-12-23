import { X } from 'lucide-react';
import type { LinkNews } from './useLinkedPatch';

/** Along the top of the picture: whose sound this is now, and where the last one went. */
export function LinkNote({ news, onClose }: { news: LinkNews; onClose: () => void }) {
  return (
    <section
      aria-label="Patch from a link"
      data-testid="link-note"
      data-keep-clear
      className="pointer-events-auto absolute top-3 left-3 right-3 mx-auto max-w-md pl-4 pr-1 py-1 flex items-start gap-2 rounded-2xl bg-[#0f172a]/90 border border-white/15 shadow-[0_8px_40px_rgba(0,0,0,0.5)]"
    >
      <div role="status" className="flex-1 min-w-0 py-2.5 text-sm leading-snug text-white break-words">
        {'problem' in news ? news.problem : (
          <>
            <p><b>“{news.name}”</b>, from a link.</p>
            {news.skipped > 0 && <p className="text-white/80">{news.skipped} of its settings made no sense here and were left out.</p>}
            {news.keptAs && <p className="text-white/80">The sound you had is in Your patches as “{news.keptAs}”.</p>}
          </>
        )}
      </div>
      <button type="button" onClick={onClose} aria-label="Close this note" className="w-11 h-11 shrink-0 flex items-center justify-center rounded-full text-white/70 hover:text-white hover:bg-white/10">
        <X className="w-5 h-5" />
      </button>
    </section>
  );
}
