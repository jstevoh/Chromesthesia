// The part of a picture that is on the screen. The media fills the screen with
// `object-cover`, so a picture of another shape loses its sides or its top and bottom.
// The scan reads this part and nothing else, so a point plays the colour under it.

import type { CSSProperties } from 'react';

export interface Rect { x: number; y: number; w: number; h: number }
type Media = HTMLImageElement | HTMLVideoElement;

/** The centred part of a w × h picture that `object-fit: cover` shows in a box. */
export function coverCrop(w: number, h: number, boxW: number, boxH: number): Rect {
  if (!(w > 0 && h > 0 && boxW > 0 && boxH > 0)) return { x: 0, y: 0, w, h };
  const scale = Math.max(boxW / w, boxH / h);
  const cw = boxW / scale, ch = boxH / scale;
  return { x: (w - cw) / 2, y: (h - ch) / 2, w: cw, h: ch };
}

function shownPart(el: Media): Rect {
  return el instanceof HTMLVideoElement
    ? coverCrop(el.videoWidth, el.videoHeight, el.clientWidth, el.clientHeight)
    : coverCrop(el.naturalWidth, el.naturalHeight, el.clientWidth, el.clientHeight);
}

/** Fills the scan's canvas with what is on the screen, squeezed to the canvas's shape. */
export function drawShownPart(ctx: CanvasRenderingContext2D, el: Media) {
  // No frame yet, or between two while seeking: keep what the scan last had.
  if (el instanceof HTMLVideoElement && el.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
  const p = shownPart(el), { width, height } = ctx.canvas;
  // A see-through picture must not keep the last picture, or the last crop, behind it.
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(el, p.x, p.y, p.w, p.h, 0, 0, width, height);
}

/**
 * Where the screen's points go in a recording, which crops the picture to its own shape:
 * `drawn` is the whole picture's place there. The points stay over their colours.
 */
export function pointsRect(el: Media, w: number, h: number, drawn: Rect): Rect {
  const p = shownPart(el), scale = drawn.w / w;
  return { x: drawn.x + p.x * scale, y: drawn.y + p.y * scale, w: p.w * scale, h: p.h * scale };
}

/**
 * While the visuals are recorded, the live picture takes the recording's shape, as large as
 * fits the screen: every point is in the recording, and what is seen is what is recorded.
 */
export function viewfinder(w: number, h: number): CSSProperties {
  return {
    margin: 'auto', width: `min(100vw, calc(100dvh * ${w / h}))`, height: `min(100dvh, calc(100vw * ${h / w}))`,
    boxShadow: '0 0 0 100vmax #0A0A0B', // plain dark around it
  };
}
