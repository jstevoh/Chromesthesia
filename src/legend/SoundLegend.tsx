import { useMemo, useState, useSyncExternalStore } from 'react';
import { Music2, X } from 'lucide-react';
import type { ColourMode } from '../lib/perceptual';
import { describeSound, hueArcs, hueCss, wheelArcs, type HueArc, type LegendInput, type Trait } from './noteLegend';

const KEY = 'chromesthesia.legend';
/** `open` stays unset until the person opens or closes it; until then the screen decides. */
type Shown = { open?: boolean; names: boolean };
const load = (): Shown => {
  try { return { names: true, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return { names: true }; }
};

// Window heights: below ROOM (a phone on its side) the legend starts as its button; below
// HINT_ROOM (most phones) it waits for the first-visit hints to close, so they, it and the
// picture don't fight over one screen.
const ROOM = 560, HINT_ROOM = 750;
const onResize = (f: () => void) => { window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); };
const useWindowHeight = () => useSyncExternalStore(onResize, () => window.innerHeight);

/** Whether the legend and the note names show, remembered on this device. */
export function useLegend() {
  const [shown, setShown] = useState(load);
  const set = (change: Partial<Shown>) => {
    const next = { ...shown, ...change };
    setShown(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* no storage: it lasts this visit */ }
  };
  return { ...shown, set };
}

const R = 50, INNER = 27, LABEL = 38.5;
const spot = (turn: number, r: number) => {
  const a = (turn - 0.25) * 2 * Math.PI;
  return [R + r * Math.cos(a), R + r * Math.sin(a)] as const;
};
const slice = (from: number, to: number) => {
  const big = to - from > 0.5 ? 1 : 0;
  const [a, b, c, d] = [spot(from, R), spot(to, R), spot(to, INNER), spot(from, INNER)].map(p => p.map(n => n.toFixed(2)).join(' '));
  return `M${a}A${R} ${R} 0 ${big} 1 ${b}L${c}A${INNER} ${INNER} 0 ${big} 0 ${d}Z`;
};
const TINTS = 48;

/** The colour circle as the scanner reads it, each note on the colours that play it. */
function NoteWheel({ arcs, mode }: { arcs: HueArc[]; mode: ColourMode }) {
  return (
    <svg viewBox="0 0 100 100" role="img" aria-label={`Colour wheel of notes: ${arcs.map(a => a.note).join(', ')}`} className="w-24 h-24 shrink-0">
      {Array.from({ length: TINTS }, (_, k) => (
        <path key={k} d={slice(k / TINTS, (k + 1.15) / TINTS)} fill={hueCss((k + 0.5) / TINTS, mode)} />
      ))}
      {arcs.map(a => {
        const [x1, y1] = spot(a.from, INNER), [x2, y2] = spot(a.from, R), [x, y] = spot((a.from + a.to) / 2, LABEL);
        return (
          <g key={a.from}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#111113" strokeWidth="1.5" />
            <text x={x} y={y} textAnchor="middle" dominantBaseline="central" fontSize={arcs.length > 8 ? 10 : 13} fontWeight="700" fill="#0A0A0B">{a.note}</text>
          </g>
        );
      })}
    </svg>
  );
}

const RAMP: Record<Trait, (mode: ColourMode) => string> = {
  hue: mode => Array.from({ length: 13 }, (_, k) => hueCss(k / 12, mode)).join(', '),
  brightness: () => '#000, #fff',
  lightness: () => '#000, #fff',
  saturation: () => '#808080, #7C4DEB',
  x: () => '#2a2a30, #C4B5FD',
  y: () => '#2a2a30, #C4B5FD',
  height: () => '#C4B5FD, #2a2a30', // drawn from the top down, like y
};

/** Low to high along the trait that sets the pitch; it stands upright when that is height. */
function PitchRamp({ trait, mode }: { trait: Trait; mode: ColourMode }) {
  const upright = trait === 'y' || trait === 'height', topHigh = trait === 'height';
  return (
    <div aria-hidden="true" className={`shrink-0 flex items-center justify-between gap-1 text-[11px] text-white/80 ${upright ? 'flex-col h-24 w-10' : 'flex-col w-24'}`}>
      {upright && <span>{topHigh ? 'high' : 'low'}</span>}
      <span className={`rounded-full border border-white/25 ${upright ? 'w-3 flex-1' : 'h-3 w-full'}`} style={{ background: `linear-gradient(${upright ? 'to bottom' : 'to right'}, ${RAMP[trait](mode)})` }} />
      {upright ? <span>{topHigh ? 'low' : 'high'}</span> : <span className="flex w-full justify-between"><span>low</span><span>high</span></span>}
    </div>
  );
}

type Props = LegendInput & {
  colourMode: ColourMode;
  rootNoteIndex: number;
  /** The scale's pitch classes, or null when nothing snaps the pitch. */
  scale: number[] | null;
  legend: ReturnType<typeof useLegend>;
  /** The first-visit hints are along the bottom of the picture. */
  hintsUp: boolean;
};

/** What the sound means, over the top left of the picture; closes to a button. A tap on
 *  the card itself falls through to the picture. */
export function SoundLegend({ colourMode, rootNoteIndex, scale, legend, hintsUp, ...sound }: Props) {
  const says = describeSound(sound);
  const { hueWheel } = sound;
  const arcs = useMemo(() => hueWheel === 'even' ? hueArcs(rootNoteIndex, scale) : wheelArcs(hueWheel, scale), [hueWheel, rootNoteIndex, scale]);
  const height = useWindowHeight();
  if (hintsUp && height < HINT_ROOM) return null;
  if (!(legend.open ?? height >= ROOM)) {
    return (
      <button type="button" data-testid="legend-open" data-keep-clear onClick={() => legend.set({ open: true })}
        aria-label="Show what the sound means" title="What the sound means"
        className="fixed top-[calc(var(--header-h,72px)+12px)] left-3 z-[21] w-11 h-11 flex items-center justify-center rounded-full bg-[#0f172a]/85 border border-white/15 text-white/80 hover:text-white">
        <Music2 className="w-5 h-5" aria-hidden="true" />
      </button>
    );
  }
  return (
    <section aria-label="What the sound means" data-testid="sound-legend" data-keep-clear
      className="pointer-events-none fixed top-[calc(var(--header-h,72px)+12px)] left-3 z-[21] max-w-[calc(100vw-1.5rem)] flex items-center gap-3 p-3 rounded-2xl bg-[#0f172a]/85 border border-white/15 shadow-[0_8px_30px_rgba(0,0,0,0.4)]">
      {says.kind === 'wheel' && <NoteWheel arcs={arcs} mode={hueWheel === 'even' ? colourMode : 'hsl'} />}
      {says.kind === 'ramp' && <PitchRamp trait={says.trait} mode={colourMode} />}
      <div className="min-w-0 text-sm leading-snug text-white">
        <p className="pr-9 font-semibold">{says.pitch}</p>
        <p className="text-white/75">{says.loud}</p>
        <button type="button" role="switch" aria-checked={legend.names} onClick={() => legend.set({ names: !legend.names })}
          className="pointer-events-auto mt-1 -mb-1 min-h-11 flex items-center gap-2 text-white/90 hover:text-white">
          <span aria-hidden="true" className={`relative w-9 h-5 shrink-0 rounded-full transition-colors ${legend.names ? 'bg-emerald-500' : 'bg-white/20'}`}>
            <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${legend.names ? 'left-[1.125rem]' : 'left-0.5'}`} />
          </span>
          Note names
        </button>
      </div>
      <button type="button" onClick={() => legend.set({ open: false })} aria-label="Close the legend"
        className="pointer-events-auto absolute top-0 right-0 w-11 h-11 flex items-center justify-center rounded-full text-white/70 hover:text-white">
        <X className="w-4 h-4" aria-hidden="true" />
      </button>
    </section>
  );
}
