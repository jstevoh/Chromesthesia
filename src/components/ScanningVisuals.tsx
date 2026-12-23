import React, { useRef, useEffect } from 'react';
import type { LiveValue } from '../live/liveValue';

interface Point {
  x: number;
  y: number;
}

/** Sizes below are in units: this many cover the picture, whatever its shape or the screen's. */
const UNITS = 640 * 360;
/** The most canvas pixels drawn: past this the glow costs more than it shows. */
const MAX_PIXELS = 600_000, MAX_PIXELS_LIGHT = 400_000;
/** How long a trail takes to fade to a third, in ms. */
const TRAIL_MS = 160;

interface ScanningVisualsProps {
  pointsRef: React.RefObject<Point[]>;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  /** The frame the points' x and y are measured in. */
  width: number;
  height: number;
  isPlaying: boolean;
  transparency: number;
  /** Read on every frame: the sampled colours change without a render. */
  palette: string[] | LiveValue<string[]>;
  trippy: number;
  subtle: number;
  performanceMode?: boolean;
  pointSize?: number;
}

const ScanningVisuals: React.FC<ScanningVisualsProps> = ({
  pointsRef,
  canvasRef,
  width,
  height,
  isPlaying,
  transparency,
  palette,
  trippy,
  subtle,
  performanceMode = false,
  pointSize = 1
}) => {
  const requestRef = useRef<number>(0);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const perfFrameRef = useRef(0);
  const fadedAtRef = useRef(0);

  // Store ALL props in a single ref to avoid stale closures AND dependency array issues
  const propsRef = useRef({
    isPlaying, transparency, palette,
    trippy, subtle, width, height, performanceMode, pointSize
  });

  // Sync props to ref on every render
  propsRef.current = {
    isPlaying, transparency, palette,
    trippy, subtle, width, height, performanceMode, pointSize
  };

  // Single mount-only effect: starts the draw loop and cleans up on unmount
  useEffect(() => {
    let alive = true;
    // The canvas has the shape it is shown at. It was always 640x360, which an upright phone
    // stretched four times taller than wide: every point was an oval.
    let shownW = 0, shownH = 0;
    const measure = () => { shownW = canvasRef.current?.clientWidth ?? 0; shownH = canvasRef.current?.clientHeight ?? 0; };
    measure();
    const watching = new ResizeObserver(measure);
    if (canvasRef.current) watching.observe(canvasRef.current);

    const draw = () => {
      if (!alive) return;

      const canvas = canvasRef.current;
      if (!canvas) {
        requestRef.current = requestAnimationFrame(draw);
        return;
      }
      if (!ctxRef.current) {
        ctxRef.current = canvas.getContext('2d');
      }
      const ctx = ctxRef.current;
      if (!ctx) {
        requestRef.current = requestAnimationFrame(draw);
        return;
      }

      const {
        isPlaying: currentIsPlaying,
        transparency: currentTransparency,
        trippy: currentTrippy,
        subtle: currentSubtle,
        width: frameW,
        height: frameH,
        performanceMode: isPerfMode,
        pointSize: currentPointSize
      } = propsRef.current;
      const { palette: given } = propsRef.current, currentPalette = Array.isArray(given) ? given : given.get();

      // When not playing, clear and keep polling
      if (!currentIsPlaying) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctxRef.current = null;
        requestRef.current = requestAnimationFrame(draw);
        return;
      }

      // Performance mode: throttle visuals to ~30fps
      if (isPerfMode && perfFrameRef.current++ % 2 !== 0) {
        requestRef.current = requestAnimationFrame(draw);
        return;
      }

      const frameNow = Date.now();

      if (!shownW || !shownH) {
        requestRef.current = requestAnimationFrame(draw);
        return;
      }
      const density = Math.min(window.devicePixelRatio || 1, Math.sqrt((isPerfMode ? MAX_PIXELS_LIGHT : MAX_PIXELS) / (shownW * shownH)));
      const pxW = Math.round(shownW * density), pxH = Math.round(shownH * density);
      if (canvas.width !== pxW || canvas.height !== pxH) { canvas.width = pxW; canvas.height = pxH; }
      const unit = Math.sqrt(pxW * pxH / UNITS); // canvas pixels
      ctx.setTransform(unit, 0, 0, unit, 0, 0);
      const cw = pxW / unit;
      const ch = pxH / unit;
      const cwHalf = cw / 2;
      const chHalf = ch / 2;

      // Trails: what was drawn fades by the clock, whatever the frame rate. It is replaced by
      // its fainter self, not drawn over itself, which only ever added up until the whole
      // picture was covered. Under 15 ms the steps would be too small for 8-bit colour to fade.
      const sinceFade = frameNow - fadedAtRef.current;
      if (sinceFade >= 15) {
        fadedAtRef.current = frameNow;
        const kept = Math.exp(-sinceFade / (TRAIL_MS * (1 + currentSubtle)));
        ctx.save();
        if (isPerfMode) {
          ctx.globalCompositeOperation = 'destination-out';
          ctx.globalAlpha = 1 - kept;
          ctx.fillRect(0, 0, cw, ch);
        } else {
          ctx.globalCompositeOperation = 'copy';
          ctx.globalAlpha = kept;
          ctx.translate(cwHalf, chHalf);
          ctx.rotate(0.002 + (currentTrippy * 0.02));
          const scale = 1.005 + (currentTrippy * 0.01);
          ctx.scale(scale, scale);
          ctx.drawImage(canvas, -cwHalf, -chHalf, cw, ch);
        }
        ctx.restore();
        if (!isPerfMode && currentTrippy > 0.01 && Math.random() > (0.98 - currentTrippy * 0.05)) {
          ctx.clearRect(0, Math.random() * ch, cw, 20 * (1 + currentTrippy));
        }
      }

      const rawPoints = pointsRef.current || [];
      if (rawPoints.length === 0) {
        requestRef.current = requestAnimationFrame(draw);
        return;
      }

      // Clamp all points to the visible canvas area
      const points = rawPoints.map(p => ({
        x: Math.max(0, Math.min(1, p.x / frameW)) * cw,
        y: Math.max(0, Math.min(1, p.y / frameH)) * ch
      }));

      // --- Draw connecting lines (MUCH more visible) ---
      if (points.length >= 2) {
        ctx.lineWidth = Math.max(2, 2 + (currentTrippy * 3));
        ctx.globalAlpha = Math.max(0.6, currentTransparency);

        let baseColor = 'rgba(255, 255, 255, 0.7)';
        if (currentPalette.length > 0) {
          baseColor = currentPalette[0];
        }

        if (isPerfMode) {
          ctx.beginPath();
          points.forEach((p, i) => {
            if (i === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
          });
          ctx.strokeStyle = baseColor;
          ctx.shadowColor = 'rgba(255, 255, 255, 0.5)';
          ctx.shadowBlur = 6 * unit; // the one size the transform doesn't scale
          ctx.stroke();
          ctx.shadowBlur = 0;
        } else {
          // Chromatic aberration (3-pass) with stronger colors
          let baseColors = ['rgba(255, 50, 50, 0.5)', 'rgba(255, 255, 255, 0.7)', 'rgba(50, 200, 255, 0.5)'];
          if (currentPalette.length >= 3) {
            baseColors = currentPalette.slice(0, 3);
          }

          const path = new Path2D();
          points.forEach((p, i) => {
            const glitchAmount = currentTrippy * 10;
            const glitchX = (Math.random() - 0.5) * glitchAmount;
            const glitchY = (Math.random() - 0.5) * glitchAmount;
            if (i === 0) path.moveTo(p.x + glitchX, p.y + glitchY);
            else path.lineTo(p.x + glitchX, p.y + glitchY);
          });

          const offset = 3 * (1 + currentTrippy * 2);
          ctx.shadowColor = 'rgba(255, 100, 100, 0.4)';
          ctx.shadowBlur = 8 * unit;
          ctx.save(); ctx.translate(-offset, 0); ctx.strokeStyle = baseColors[0]; ctx.stroke(path); ctx.restore();
          ctx.shadowColor = 'rgba(255, 255, 255, 0.5)';
          ctx.strokeStyle = baseColors[1]; ctx.stroke(path);
          ctx.shadowColor = 'rgba(100, 200, 255, 0.4)';
          ctx.save(); ctx.translate(offset, 0); ctx.strokeStyle = baseColors[2]; ctx.stroke(path); ctx.restore();
          ctx.shadowBlur = 0;
        }
      }

      // --- Draw points (MUCH larger and brighter) ---
      for (let i = 0; i < points.length; i++) {
        const p = points[i];
        let pointColor: string;

        if (currentPalette.length > 0) {
          pointColor = currentPalette[i % currentPalette.length];
        } else {
          const hue = (frameNow / 20 + i * 20) % 360;
          pointColor = `hsla(${hue}, 100%, 70%, 0.9)`;
        }

        // Minimum visible radius of 4px, scales with pointSize
        const baseRadius = Math.max(4, currentPointSize * 1.5);

        // Outer glow — always visible, bigger
        const glowPulse = 1 + Math.sin(frameNow / 200 + i) * 0.3;
        const glowRadius = baseRadius * 3 * glowPulse * (1 + currentTrippy);
        ctx.fillStyle = pointColor;
        ctx.globalAlpha = 0.25;
        ctx.beginPath();
        ctx.arc(p.x, p.y, glowRadius, 0, Math.PI * 2);
        ctx.fill();

        if (!isPerfMode) {
          // Mid glow ring
          ctx.globalAlpha = 0.4;
          ctx.beginPath();
          ctx.arc(p.x, p.y, baseRadius * 2 * glowPulse, 0, Math.PI * 2);
          ctx.fill();
        }

        // Core point — bright white, always visible
        ctx.fillStyle = 'white';
        ctx.globalAlpha = 1;
        ctx.shadowColor = pointColor;
        ctx.shadowBlur = (isPerfMode ? 8 : 15) * unit;
        ctx.beginPath();
        const coreRadius = isPerfMode ? baseRadius : baseRadius * (1 + currentTrippy * 0.5);
        ctx.arc(p.x, p.y, coreRadius, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;

        // Energy lines — longer and more visible
        if (!isPerfMode) {
          ctx.strokeStyle = pointColor;
          ctx.lineWidth = Math.max(1.5, 1.5 + currentTrippy);
          ctx.globalAlpha = 0.7;
          const angle = (frameNow / (300 - currentTrippy * 200)) + (i * Math.PI * 2 / points.length);
          const length = (25 + Math.sin(frameNow / 100 + i) * 15) * (1 + currentTrippy * 2);
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x + Math.cos(angle) * length, p.y + Math.sin(angle) * length);
          ctx.stroke();

          if (currentTrippy > 0.2) {
            ctx.globalAlpha = 0.4;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p.x + Math.cos(-angle * 1.5) * length * 0.7, p.y + Math.sin(-angle * 1.5) * length * 0.7);
            ctx.stroke();
          }
        }
      }

      ctx.globalAlpha = 1;
      requestRef.current = requestAnimationFrame(draw);
    };

    // Start the loop immediately on mount
    requestRef.current = requestAnimationFrame(draw);

    return () => {
      alive = false;
      watching.disconnect();
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Mount-only: all prop changes read via propsRef

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full z-10 pointer-events-none mix-blend-screen"
      style={{ filter: performanceMode ? undefined : 'drop-shadow(0 0 12px rgba(255,255,255,0.6))' }}
    />
  );
};

export default ScanningVisuals;
