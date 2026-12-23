import { useEffect, useRef, useState } from 'react';
import { Film, LoaderCircle } from 'lucide-react';
import { drawPicture } from '../firstRun/demoPicture';
import { DEMOS, type Demo } from './demos';

/** A frame from the middle of a video's loop; a still picture ignores it. */
const THUMB_AT = 4;

function Thumb({ demo, turn }: { demo: Demo; turn: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  // One a frame, so opening the panel stays smooth on a phone.
  useEffect(() => {
    let left = turn + 1, id = 0;
    const next = () => {
      if (left-- > 0) { id = requestAnimationFrame(next); return; }
      const c = ref.current, x = c?.getContext('2d');
      if (c && x) demo.scene(x, c.width, c.height, THUMB_AT);
    };
    next();
    return () => cancelAnimationFrame(id);
  }, [demo, turn]);
  return <canvas ref={ref} width={320} height={200} aria-hidden="true" className="block w-full aspect-[8/5] bg-white/5" />;
}

/** A video's file as an object URL: the whole of it, so it loops without asking the network again. */
async function fetchClip(url: string, signal: AbortSignal): Promise<string> {
  const res = await fetch(url, { signal });
  const file = await res.blob();
  // Hosting answers a missing file with the page itself and a 200.
  if (!res.ok || file.type.startsWith('text/')) throw new Error(`No video at ${url} (${res.status})`);
  return URL.createObjectURL(file);
}

type Props = {
  /** Called in the tap itself, while it can still start the audio. */
  onPick: () => void;
  /** The picture or video is ready to be shown and played. */
  onShow: (demo: Demo, url: string) => void;
};

/** The pictures and videos the app ships with; each opens with the sound made for it. */
export function DemoGallery({ onPick, onShow }: Props) {
  const [loading, setLoading] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const pick = async (demo: Demo) => {
    onPick();
    request.current?.abort(); // the last one picked wins
    const mine = request.current = new AbortController();
    setFailed(null); setLoading(null);
    const aspect = window.innerWidth / window.innerHeight;
    if (!demo.clip) { onShow(demo, drawPicture(demo.scene, aspect)); return; }
    setLoading(demo.id);
    try {
      const url = await fetchClip(aspect < 1 ? demo.clip.tall : demo.clip.wide, mine.signal);
      if (mine.signal.aborted) { URL.revokeObjectURL(url); return; }
      onShow(demo, url);
    } catch (e) {
      if (mine.signal.aborted) return;
      console.error('Demo video:', e);
      setFailed(demo.name);
    }
    setLoading(null);
  };

  return (
    <div data-testid="demo-gallery">
      <p className="text-[11px] leading-snug text-white/55 px-1 mb-3">Or try one of ours. Each opens with a sound made for it.</p>
      <div className="grid grid-cols-2 @sm:grid-cols-4 gap-3">
        {DEMOS.map((demo, i) => (
          <button
            key={demo.id}
            type="button"
            data-demo={demo.id}
            onClick={() => { void pick(demo); }}
            className="relative flex flex-col rounded-xl overflow-hidden text-left bg-white/5 border border-white/10 hover:border-emerald-500/60 transition-colors cursor-pointer"
          >
            <Thumb demo={demo} turn={i} />
            {demo.clip && (
              <span className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/65 text-white flex items-center justify-center">
                {loading === demo.id ? <LoaderCircle className="w-3.5 h-3.5 animate-spin" aria-label="Loading" /> : <Film className="w-3.5 h-3.5" aria-label="Video" />}
              </span>
            )}
            <span className="px-2.5 py-2">
              <span className="block text-[12px] leading-tight font-semibold text-white">{demo.name}</span>
              <span className="block text-[10px] leading-tight text-white/60 mt-0.5">{demo.patch}</span>
            </span>
          </button>
        ))}
      </div>
      {failed && <p role="alert" className="text-[11px] text-white/80 px-1 mt-3">{failed} didn't load. Check the connection and try again.</p>}
    </div>
  );
}
