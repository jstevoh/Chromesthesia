import { useEffect, useRef, type RefObject } from 'react';
import { noteName, placeNames, type NamedPoint, type Rect } from './noteLegend';

/** A scan point in the visuals canvas's pixels; `freq` only while its voice sounds. */
export type ScanPoint = { x: number; y: number; freq?: number };

type Props = {
  pointsRef: RefObject<ScanPoint[]>;
  /** The size of the canvas the points are measured in. */
  width: number; height: number;
};

const HEIGHT = 20, PAD = 6, GAP = 11;

/**
 * Each sounding point's note, beside it (roadmap 1.31). Its own canvas, in screen pixels:
 * the visuals canvas is stretched to the window, which would squash the letters.
 */
export function NoteNames({ pointsRef, width, height }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current, ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const sides: Parameters<typeof placeNames>[5] = [];
    let frame = 0, drawn: ScanPoint[] | null = null;
    const draw = () => {
      frame = requestAnimationFrame(draw);
      if (pointsRef.current === drawn) return; // the scan loop makes a new list every time
      drawn = pointsRef.current;
      const W = canvas.clientWidth, H = canvas.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
        canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.font = '600 12px "Geist Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const names: string[] = [];
      const points = drawn.map((p, i): NamedPoint | null => {
        if (!p.freq) return null;
        names[i] = noteName(p.freq);
        return { x: p.x / width * W, y: p.y / height * H, w: Math.ceil(ctx.measureText(names[i]).width) + PAD * 2 };
      });
      const at = canvas.getBoundingClientRect(); // not the whole screen while recording
      const clear = [...document.querySelectorAll('header, [data-keep-clear]')].map((e): Rect => {
        const r = e.getBoundingClientRect();
        return { x: r.left - at.left - 4, y: r.top - at.top - 4, w: r.width + 8, h: r.height + 8 };
      });
      placeNames(points, HEIGHT, GAP, { x: 2, y: 2, w: W - 4, h: H - 4 }, clear, sides).forEach((r, i) => {
        if (!r) return;
        ctx.fillStyle = 'rgba(10, 10, 11, 0.78)';
        ctx.beginPath();
        ctx.roundRect(r.x, r.y, r.w, r.h, 6);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.fillText(names[i], r.x + r.w / 2, r.y + r.h / 2 + 0.5);
      });
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [pointsRef, width, height]);
  return <canvas ref={canvasRef} data-testid="note-names" aria-hidden="true" className="absolute inset-0 w-full h-full z-[11] pointer-events-none" />;
}
