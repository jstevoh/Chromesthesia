// "Your patches" in the Optical panel (PLAN 30, roadmap 1.28): keep the whole sound by name
// on this device, as a file to back up or send, or as a link (1.33).
import { useEffect, useState, type ChangeEvent } from 'react';
import { Download, FolderOpen, Link, Trash2 } from 'lucide-react';
import { downloadFile } from '../audio/recordingFormats';
import { useLibrary } from './library';
import { MAX_FILE_BYTES, MAX_NAME, cleanName, patchFileName, readPatch, writePatch, type Opened, type OpenedPatch } from './patchFile';
import { linkCode } from './useLinkedPatch';
import type { Patch } from './patchFormat';

type Props = {
  patchNow: Patch;
  /** The picture on screen as data, or null; asked for only when it is to be sent. */
  picture: () => string | null;
  /** Whether what is on screen is a picture, not a video or the camera. */
  hasPicture: boolean;
  onOpen: (opened: OpenedPatch) => void;
  compact: boolean;
};

// Heights by padding: menus.css sets the least height a panel's buttons can have.
const button = 'py-3 pointer-coarse:min-h-[44px] px-4 rounded-xl text-[11px] font-bold transition-colors flex items-center justify-center gap-2';
const plain = `${button} bg-white/10 text-white hover:bg-white/20`;

export default function YourPatches({ patchNow, picture, hasPicture, onOpen, compact }: Props) {
  const library = useLibrary();
  const [name, setName] = useState('');
  const [withPicture, setWithPicture] = useState(false);
  const [said, setSaid] = useState<{ text: string; bad?: boolean; undo?: () => void } | null>(null);

  const [link, setLink] = useState<string | null>(null); // shown only when it couldn't be copied

  // Ready before the tap: a browser only copies or shares soon after one.
  useEffect(() => { linkCode().catch(() => { /* the tap tries again */ }); }, []);

  const nextName = () => {
    for (let n = 1; ; n++) if (!library.names.includes(`My patch ${n}`)) return `My patch ${n}`;
  };
  const typed = cleanName(name);
  const replaces = library.names.includes(typed);

  const save = () => {
    const as = typed || nextName(), problem = library.save(as, patchNow);
    if (!problem) setName(as);
    setSaid(problem ? { text: problem, bad: true } : { text: `${replaces ? 'Replaced' : 'Saved'} “${as}”.` });
  };
  const opened = (o: Opened) => {
    if ('problem' in o) return setSaid({ text: o.problem, bad: true });
    onOpen(o);
    setName(o.name);
    setSaid({ text: `Opened “${o.name}”.${o.skipped ? ` ${o.skipped} of its settings made no sense here and were left out.` : ''}` });
  };
  const remove = (n: string) => {
    const putBack = library.remove(n);
    setSaid({ text: `Deleted “${n}”.`, undo: () => { putBack(); setSaid({ text: `“${n}” is back.` }); } });
  };
  const toLink = async () => {
    const as = typed || nextName();
    setLink(null);
    if (typeof CompressionStream !== 'function') return setSaid({ text: 'This browser is too old to make a link. Save it to a file instead.', bad: true });
    const url = await linkCode().then(m => m.patchLink(as, patchNow, location.origin + location.pathname)).catch(() => null);
    if (!url) return setSaid({ text: "The link couldn't be made: part of the app didn't load. Try again, or save it to a file.", bad: true });
    // A phone's own share sheet, or the clipboard.
    if (matchMedia('(pointer: coarse)').matches && navigator.share) {
      try { await navigator.share({ title: `${as} · Chromesthesia`, url }); return setSaid({ text: `Shared a link to “${as}”.` }); }
      catch (e) { if (e instanceof DOMException && e.name === 'AbortError') return setSaid(null); }
    }
    try { await navigator.clipboard.writeText(url); setSaid({ text: `Copied a link to “${as}”. It carries the sound and the look, not your picture.` }); }
    catch { setLink(url); setSaid({ text: `Here is the link to “${as}”. The browser wouldn't copy it, so copy it from the box.` }); }
  };
  const toFile = () => {
    const as = typed || nextName(), sent = withPicture && hasPicture ? picture() : null;
    downloadFile(new Blob([writePatch(as, patchNow, sent, true)], { type: 'application/json' }), patchFileName(as));
    setSaid(withPicture && hasPicture && !sent
      ? { text: `Made a file of “${as}”, without the picture: the browser wouldn't let it be read.`, bad: true }
      : { text: `Made a file of “${as}”${sent ? ' with its picture' : ''}.` });
  };
  const fromFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.target, file = input.files?.[0];
    if (!file) return;
    try {
      opened(file.size > MAX_FILE_BYTES ? { problem: 'That file is too big to be a patch.' } : readPatch(await file.text()));
    } catch { setSaid({ text: "That file couldn't be read.", bad: true }); }
    input.value = ''; // so the same file can be opened again
  };

  return (
    <section data-testid="your-patches" role="group" aria-label="Your patches" className="space-y-3">
      <h3 className="text-[10px] text-white/40 uppercase tracking-[0.3em] font-black">Your patches</h3>
      <form className="flex gap-2" onSubmit={e => { e.preventDefault(); save(); }}>
        <input
          aria-label="Name of this patch" type="text" value={name} maxLength={MAX_NAME} placeholder="Name this sound" autoComplete="off" enterKeyHint="done"
          onChange={e => setName(e.target.value)}
          className="min-w-0 flex-1 py-3 bg-white/5 border border-white/10 rounded-xl px-4 text-[12px] text-white placeholder:text-white/60 outline-none focus:border-emerald-500"
        />
        <button type="submit" className={`${button} shrink-0 bg-white text-[#0f172a] hover:bg-white/90`}>{replaces ? 'Replace' : 'Save'}</button>
      </form>

      <div role="status" className={said ? `flex items-center justify-between gap-3 text-[11px] leading-snug ${said.bad ? 'text-amber-300' : 'text-white/80'}` : ''}>
        {said && <span className="min-w-0 break-words">{said.text}</span>}
        {said?.undo && <button type="button" onClick={said.undo} className={`${plain} shrink-0`}>Undo</button>}
      </div>

      {library.names.length > 0 && (
        <ul className="max-h-60 overflow-y-auto rounded-xl border border-white/10 divide-y divide-white/10">
          {library.names.map(n => (
            <li key={n} className="flex items-stretch">
              <button type="button" onClick={() => opened(library.open(n))} aria-label={`Open ${n}`} className="min-w-0 flex-1 px-4 py-3 text-left text-[12px] text-white break-words hover:bg-white/10 transition-colors">{n}</button>
              <button type="button" onClick={() => remove(n)} aria-label={`Delete ${n}`} title={`Delete ${n}`} className="shrink-0 w-11 flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 transition-colors"><Trash2 className="w-4 h-4" /></button>
            </li>
          ))}
        </ul>
      )}

      {link && <input type="text" readOnly value={link} aria-label="Link to this patch" onFocus={e => e.target.select()} className="w-full py-3 bg-white/5 border border-white/10 rounded-xl px-4 text-[12px] font-mono text-white outline-none focus:border-emerald-500" />}

      <button type="button" onClick={() => void toLink()} className={`${plain} w-full`}><Link className="w-4 h-4 shrink-0" aria-hidden="true" />Share a link</button>
      <div className={`grid gap-2 ${compact ? 'grid-cols-1' : 'grid-cols-2'}`}>
        <button type="button" onClick={toFile} className={plain}><Download className="w-4 h-4 shrink-0" aria-hidden="true" />Save to a file</button>
        <label className={`${plain} cursor-pointer focus-within:ring-2 focus-within:ring-inset focus-within:ring-white`}>
          <FolderOpen className="w-4 h-4 shrink-0" aria-hidden="true" />Open a file
          <input type="file" accept=".json,application/json" className="sr-only" onChange={e => void fromFile(e)} />
        </label>
      </div>
      <label className={`flex items-center gap-3 py-2 pointer-coarse:min-h-[44px] text-[11px] leading-snug ${hasPicture ? 'text-white/80 cursor-pointer' : 'text-white/60'}`}>
        <input type="checkbox" checked={withPicture && hasPicture} disabled={!hasPicture} onChange={e => setWithPicture(e.target.checked)} className="w-5 h-5 shrink-0 accent-emerald-500" />
        {hasPicture ? 'Put the picture in the file too' : 'A file can carry a picture, but not a video or the camera'}
      </label>
    </section>
  );
}
