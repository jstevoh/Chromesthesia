// The preset browser (PLAN 32, roadmap 1.29): every patch, drone, scene and sequence the app
// ships with, and the player's own patches, to search, star and hear with one tap.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { LibraryBig, Search, Star, X } from 'lucide-react';
import { PanelKeys } from '../a11y/PanelKeys';
import { useLibrary } from '../patch/library';
import type { OpenedPatch } from '../patch/patchFile';
import { CATALOGUE, idOf, matches, type Entry, type Tab } from './catalogue';
import { useFavourites } from './favourites';

const TABS: Record<Tab, { label: string; about: string }> = {
  all: { label: 'All', about: 'Tap one to hear it. Start with a patch, then add a drone and a sequence.' },
  patch: { label: 'Patches', about: 'What the points on the picture play. A new patch switches the drone and sequence off.' },
  drone: { label: 'Drones', about: 'A held chord under the patch. Tap it again to switch it off.' },
  scene: { label: 'Scenes', about: 'A drone with a sequence made for it. Tap it again to switch both off.' },
  sequence: { label: 'Sequences', about: 'Sixteen steps beside the patch. Tap it again to switch it off.' },
  yours: { label: 'Yours', about: 'The patches you saved. Opening one replaces the whole sound.' },
};

// A phone's panel covers the picture, so it is closed and opened often: it opens where it was.
const last = { query: '', starred: false, scroll: 0 };

type Props = {
  tab: Tab;
  setTab: (tab: Tab) => void;
  /** The ids of what is switched on now. */
  on: ReadonlySet<string>;
  isPlaying: boolean;
  onPick: (entry: Entry) => void;
  onOpen: (opened: OpenedPatch) => void;
  onClose: () => void;
};

const chip = 'min-h-9 pointer-coarse:min-h-11 px-3 rounded-lg text-[12px] font-semibold transition-colors';
const lit = (is: boolean) => is ? 'bg-emerald-500 text-white' : 'bg-white/10 text-white/80 hover:bg-white/20';

export default function PresetBrowser({ tab, setTab, on, isPlaying, onPick, onOpen, onClose }: Props) {
  const favourites = useFavourites(), library = useLibrary();
  const [query, setQuery] = useState(last.query);
  const [starred, setStarred] = useState(last.starred);
  const [said, setSaid] = useState('');
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => { if (scroller.current) scroller.current.scrollTop = last.scroll; }, []);
  useEffect(() => { last.query = query; last.starred = starred; }, [query, starred]);
  const toTop = () => { if (scroller.current) scroller.current.scrollTop = 0; };

  const groups = useMemo(() => {
    const found = new Map<string, Entry[]>();
    for (const e of CATALOGUE) {
      if ((tab !== 'all' && tab !== e.kind) || (starred && !favourites.ids.has(e.id)) || !matches(e, query.trim())) continue;
      found.set(e.group, [...(found.get(e.group) ?? []), e]);
    }
    return [...found];
  }, [tab, starred, query, favourites.ids]);
  const yours = tab !== 'all' && tab !== 'yours' ? []
    : library.names.filter(name => (!starred || favourites.ids.has(idOf('yours', name))) && matches({ name, group: 'Your patches' }, query.trim()));
  const count = groups.reduce((n, [, entries]) => n + entries.length, yours.length);
  const playing = CATALOGUE.filter(e => on.has(e.id)).map(e => e.name);

  const star = (id: string, name: string) => {
    const is = favourites.ids.has(id);
    return (
      <button type="button" aria-label={`Favourite ${name}`} aria-pressed={is}
        onClick={() => setSaid(favourites.toggle(id) ? '' : "This browser won't keep favourites: its storage is full or switched off.")}
        className={`shrink-0 w-11 flex items-center justify-center rounded-r-xl transition-colors hover:bg-white/10 ${is ? 'text-amber-300' : 'text-white/60 hover:text-white'}`}
      >
        <Star className={`w-4 h-4 ${is ? 'fill-current' : ''}`} aria-hidden="true" />
      </button>
    );
  };
  const row = (id: string, name: string, about: string, plays: string, pressed: boolean | undefined, press: () => void) => (
    <li key={id} data-preset={id} className={`flex items-stretch rounded-xl border ${pressed ? 'bg-emerald-500/20 border-emerald-400' : 'bg-white/5 border-white/10'}`}>
      <button type="button" aria-pressed={pressed} onClick={press} className="min-w-0 flex-1 px-3 py-2.5 text-left rounded-l-xl hover:bg-white/10 transition-colors">
        <span className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 break-words text-[13px] font-semibold text-white">{name}</span>
          {plays && <span className="shrink-0 text-[11px] text-emerald-400">{plays}</span>}
        </span>
        {about && <span className="block mt-0.5 text-[12px] leading-snug text-white/65">{about}</span>}
      </button>
      {star(id, name)}
    </li>
  );
  const section = (title: string, rows: ReactNode) => (
    <section key={title} role="group" aria-label={title}>
      <h3 className="sticky top-0 z-10 py-2 bg-[#0f172a] text-[12px] font-semibold text-white/80">{title}</h3>
      <ul className="space-y-1.5">{rows}</ul>
    </section>
  );
  const openYours = (name: string) => {
    const opened = library.open(name);
    if ('problem' in opened) return setSaid(opened.problem);
    onOpen(opened);
    setSaid(`Opened “${name}”.`);
  };

  return (
    <motion.div role="dialog" aria-label="Presets" tabIndex={-1} data-testid="preset-browser"
      initial={{ opacity: 0, x: -400 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -400 }}
      className="menu-panel fixed top-0 left-0 bottom-0 sm:top-[calc(var(--header-h,0px)+8px)] sm:left-4 sm:bottom-4 w-full sm:w-[420px] max-w-full bg-[#0f172a] sm:squircle p-4 z-50 shadow-2xl flex flex-col gap-3 sm:border border-white/10 text-white"
    >
      <PanelKeys onClose={onClose} />
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 shrink-0 bg-emerald-500 rounded-xl flex items-center justify-center"><LibraryBig className="w-5 h-5" aria-hidden="true" /></div>
          <h2 className="text-xl font-black uppercase tracking-tighter">Presets</h2>
        </div>
        <button type="button" aria-label="Close the presets" onClick={onClose} className="w-11 h-11 -mr-2 flex items-center justify-center text-white/60 hover:text-white"><X className="w-5 h-5" aria-hidden="true" /></button>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/60 pointer-events-none" aria-hidden="true" />
        <input type="text" aria-label="Search presets" placeholder="Search: bells, slow, techno" value={query} autoComplete="off" enterKeyHint="search"
          onChange={e => { setQuery(e.target.value); toTop(); }}
          className="w-full py-2.5 pl-9 pr-11 bg-white/5 border border-white/10 rounded-xl text-[13px] text-white placeholder:text-white/60 outline-none focus:border-emerald-500"
        />
        {query && <button type="button" aria-label="Clear the search" onClick={() => { setQuery(''); toTop(); }} className="absolute right-0 inset-y-0 w-11 flex items-center justify-center text-white/60 hover:text-white"><X className="w-4 h-4" aria-hidden="true" /></button>}
      </div>

      <div className="flex flex-wrap gap-1.5">
        <div role="group" aria-label="Kind of preset" className="contents">
          {(Object.keys(TABS) as Tab[]).map(t => (
            <button key={t} type="button" aria-pressed={tab === t} onClick={() => { setTab(t); toTop(); }} className={`${chip} ${lit(tab === t)}`}>{TABS[t].label}</button>
          ))}
        </div>
        <button type="button" aria-pressed={starred} onClick={() => { setStarred(!starred); toTop(); }} className={`${chip} flex items-center gap-1.5 ${lit(starred)}`}>
          <Star className={`w-3.5 h-3.5 ${starred ? 'fill-current' : ''}`} aria-hidden="true" />Favourites
        </button>
      </div>
      <p className="text-[12px] leading-snug text-white/65">{TABS[tab].about}</p>

      <div ref={scroller} onScroll={e => { last.scroll = e.currentTarget.scrollTop; }} className="flex-1 min-h-0 overflow-y-auto custom-scrollbar pr-1 space-y-3">
        {yours.length > 0 && section('Your patches', yours.map(name => row(idOf('yours', name), name, '', '', undefined, () => openYours(name))))}
        {groups.map(([title, entries]) => section(title, entries.map(e => row(e.id, e.name, e.description, e.plays, on.has(e.id), () => { setSaid(''); onPick(e); }))))}
        {count === 0 && (
          <div className="py-8 text-center space-y-3 text-[13px] leading-snug text-white/80">
            <p>{query.trim() ? `Nothing here matches “${query.trim()}”.`
              : starred ? 'No favourites here yet. Tap the star beside a preset to keep it here.'
              : 'Nothing saved yet. Name and save a sound in the Optical panel, and it is here too.'}</p>
            {(query.trim() || starred) && <button type="button" onClick={() => { setQuery(''); setStarred(false); setTab('all'); }} className={`${chip} ${lit(false)}`}>Show every preset</button>}
          </div>
        )}
      </div>

      <p role="status" data-testid="on-now" className="pt-2 border-t border-white/10 text-[12px] leading-snug text-white/80">
        {said || (playing.length ? `${isPlaying ? 'On now' : 'Ready to play'}: ${playing.join(', ')}` : 'Nothing from the list is on.')}
      </p>
    </motion.div>
  );
}

/** Beside a panel's own list of presets: opens the browser on that kind. */
export function BrowseButton({ what, onClick }: { what: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={`Browse all ${what}`} onClick={onClick} className="px-3 py-1.5 rounded-lg bg-white/10 text-[11px] font-semibold text-white hover:bg-white/20 transition-colors">Browse all</button>
  );
}
