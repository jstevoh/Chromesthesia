// Composites the active media source and scan visuals onto the recording canvas during visualization-only capture.
import type React from 'react';
import { useEffect } from 'react';
import { pointsRect } from '../lib/shownPart';

type Props = {
  isRecording: boolean;
  recordingCapture: 'visualization' | 'full';
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  mediaType: 'image' | 'video';
  imageRef: React.RefObject<HTMLImageElement | null>;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  isWebcamActive: boolean;
  webcamVideoRef: React.RefObject<HTMLVideoElement | null>;
  visualsCanvasRef: React.RefObject<HTMLCanvasElement | null>;
};

export function useCompositing({
  isRecording,
  recordingCapture,
  canvasRef,
  mediaType,
  imageRef,
  videoRef,
  isWebcamActive,
  webcamVideoRef,
  visualsCanvasRef,
}: Props) {
  // Recording Compositing Loop — throttled to target FPS to avoid GPU overload
  useEffect(() => {
    if (!isRecording) return;

    const isFullCapture = recordingCapture === 'full';

    // For full-interface capture, getDisplayMedia handles everything — no compositing needed
    if (isFullCapture) return;

    // For visualization-only: composite onto the recording canvas
    if (!canvasRef.current) return;
    const recordingCanvas = canvasRef.current;
    const ctx = recordingCanvas.getContext('2d');
    if (!ctx) return;

    // Enable high-quality upscaling and configure context
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    let animationFrameId: number;
    const targetFPS = 30;
    const frameInterval = 1000 / targetFPS;
    let lastFrameTime = 0;

    const draw = (timestamp: number) => {
      animationFrameId = requestAnimationFrame(draw);

      // Throttle to target FPS
      const elapsed = timestamp - lastFrameTime;
      if (elapsed < frameInterval) return;
      lastFrameTime = timestamp - (elapsed % frameInterval);

      const cw = recordingCanvas.width;
      const ch = recordingCanvas.height;

      ctx.fillStyle = 'black';
      ctx.fillRect(0, 0, cw, ch);

      // Draw media source — use object-fit cover style for vertical recordings
      let source: HTMLImageElement | HTMLVideoElement | null = null;
      let srcW = 0, srcH = 0;
      let points = { x: 0, y: 0, w: cw, h: ch };
      if (mediaType === 'image' && imageRef.current) {
        source = imageRef.current;
        srcW = imageRef.current.naturalWidth || imageRef.current.width;
        srcH = imageRef.current.naturalHeight || imageRef.current.height;
      } else if (mediaType === 'video' && videoRef.current) {
        source = videoRef.current;
        srcW = videoRef.current.videoWidth || videoRef.current.width;
        srcH = videoRef.current.videoHeight || videoRef.current.height;
      } else if (isWebcamActive && webcamVideoRef.current) {
        source = webcamVideoRef.current;
        srcW = webcamVideoRef.current.videoWidth || webcamVideoRef.current.width;
        srcH = webcamVideoRef.current.videoHeight || webcamVideoRef.current.height;
      }

      if (source && srcW > 0 && srcH > 0) {
        // Cover-fit: fill canvas while maintaining aspect ratio
        const scale = Math.max(cw / srcW, ch / srcH);
        const drawW = srcW * scale;
        const drawH = srcH * scale;
        const offsetX = (cw - drawW) / 2;
        const offsetY = (ch - drawH) / 2;
        ctx.drawImage(source, offsetX, offsetY, drawW, drawH);
        points = pointsRect(source, srcW, srcH, { x: offsetX, y: offsetY, w: drawW, h: drawH });
      }

      // Overlay scan visuals
      if (visualsCanvasRef.current) {
        ctx.drawImage(visualsCanvasRef.current, points.x, points.y, points.w, points.h);
      }
    };
    animationFrameId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(animationFrameId);
  }, [isRecording, mediaType, recordingCapture, isWebcamActive]);
}
