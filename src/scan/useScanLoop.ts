// Runs the optical synthesis scan loop: samples the picture, updates voices, and keeps running while hidden for MIDI.
import type React from 'react';
import { useEffect } from 'react';
import { type Scanner, type ScanReading, type ScanSettings } from '../audio/scanner';
import { type ScannerClock, type ScannerStep } from '../audio/scannerClock';
import { ENVELOPE_LEAD } from '../audio/scannerEnvelope';
import { isBouncing } from '../bounce/offlineClock';
import { type ScanPoint } from '../legend/NoteNames';
import { type ScanFormula } from '../lib/scanFormula';
import { drawShownPart } from '../lib/shownPart';
import { type LiveValue } from '../live/liveValue';
import { type useMidi } from '../midi/useMidi';
import { whileHidden } from '../midi/whileHidden';
import { pathPlace } from '../voices/voices';

type Props = {
  synthParamsRef: React.RefObject<ScanSettings & {
    isPlaying: boolean;
    isSynthMatrixEnabled: boolean;
    scanSpeed: number;
    scanCenterX: number;
    scanCenterY: number;
    scanScale: number;
    scanPointSize: number;
    isWebcamActive: boolean;
    mediaType: 'image' | 'video';
    bpm: number;
    mutationAmount: number;
    isEvolving: boolean;
    mouseInfluence: number;
    isScanSpeedSynced: boolean;
    isLightMode: boolean;
    visualColorMode: 'preset' | 'auto';
    droneSequencerSyncToGlobal: boolean;
  }>;
  scannerRef: React.RefObject<Scanner | null>;
  samplingCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  perfFrameCountRef: React.RefObject<number>;
  samplingCtxRef: React.RefObject<CanvasRenderingContext2D | null>;
  webcamVideoRef: React.RefObject<HTMLVideoElement | null>;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  imageRef: React.RefObject<HTMLImageElement | null>;
  imageLoadsRef: React.RefObject<number>;
  cachedImageKeyRef: React.RefObject<string | null>;
  cachedImageDataRef: React.RefObject<Uint8ClampedArray | null>;
  SAMPLE_POINTS: number;
  lastFrameTimeRef: React.RefObject<number>;
  scanTimeRef: React.RefObject<number>;
  scannerClock: ScannerClock;
  phaseRef: React.RefObject<HTMLSpanElement | null>;
  scanXRef: React.RefObject<ScanFormula>;
  setFormulaXError: React.Dispatch<React.SetStateAction<string | null>>;
  scanYRef: React.RefObject<ScanFormula>;
  setFormulaYError: React.Dispatch<React.SetStateAction<string | null>>;
  autoPaletteFrameCountRef: React.RefObject<number>;
  autoPalette: LiveValue<string[]>;
  HAS_HOVER: boolean;
  mousePosRef: React.RefObject<{ x: number; y: number } | null>;
  mutationOffsetsRef: React.RefObject<{ x: number; y: number }[]>;
  scanPointsRef: React.RefObject<ScanPoint[]>;
  scanRef: React.RefObject<(step?: ScannerStep) => boolean>;
  audioContextRef: React.RefObject<AudioContext | null>;
  frameRef: React.RefObject<(step?: ScannerStep) => void>;
  requestRef: React.RefObject<number | null>;
  midi: ReturnType<typeof useMidi>;
};

export function useScanLoop({
  synthParamsRef,
  scannerRef,
  samplingCanvasRef,
  perfFrameCountRef,
  samplingCtxRef,
  webcamVideoRef,
  videoRef,
  imageRef,
  imageLoadsRef,
  cachedImageKeyRef,
  cachedImageDataRef,
  SAMPLE_POINTS,
  lastFrameTimeRef,
  scanTimeRef,
  scannerClock,
  phaseRef,
  scanXRef,
  setFormulaXError,
  scanYRef,
  setFormulaYError,
  autoPaletteFrameCountRef,
  autoPalette,
  HAS_HOVER,
  mousePosRef,
  mutationOffsetsRef,
  scanPointsRef,
  scanRef,
  audioContextRef,
  frameRef,
  requestRef,
  midi,
}: Props) {
  // Sound Synthesis Loop — mount-only effect, reads all params from refs
  useEffect(() => {
    let alive = true;

    // Sample the picture and set the voices: every animation frame, or with the Step
    // Sequencer on once per `step`, at the step's time. False: not ready, call again.
    const scan = (step?: ScannerStep): boolean => {

    const settings = synthParamsRef.current;
    const {
      isPlaying, isSynthMatrixEnabled, scanSpeed, scanCenterX, scanCenterY, scanScale, scanPointSize,
      isWebcamActive, mediaType, bpm, mutationAmount, isEvolving, mouseInfluence, voiceCount, voicesOn,
      isScanSpeedSynced, isLightMode, visualColorMode,
    } = settings;
    const scanner = scannerRef.current;

    if (!isPlaying || !isSynthMatrixEnabled || !samplingCanvasRef.current || !scanner) {
      return true;
    }

    // Performance mode: throttle to ~30fps by skipping every other frame
    if (!step && isLightMode && perfFrameCountRef.current++ % 2 !== 0) {
      return true;
    }

    const canvas = samplingCanvasRef.current;

    // Cache the 2D context — getContext is non-trivial; no need to call every frame
    if (!samplingCtxRef.current) {
      samplingCtxRef.current = canvas.getContext('2d', { willReadFrequently: true });
    }
    const ctx = samplingCtxRef.current;
    if (!ctx) {
      return true;
    }

    // Optimization: Limit sampling resolution for performance
    const sampleW = isLightMode ? 160 : 320;
    const sampleH = isLightMode ? 90 : 180;

    // If video or webcam, draw current frame to canvas every frame (content changes)
    if (isWebcamActive && webcamVideoRef.current) {
      const video = webcamVideoRef.current;
      if (video.readyState >= 2) {
        if (canvas.width !== sampleW || canvas.height !== sampleH) {
          canvas.width = sampleW;
          canvas.height = sampleH;
          samplingCtxRef.current = null;
          return false;
        }
        drawShownPart(ctx, video);
      }
    } else if (mediaType === 'video' && videoRef.current) {
      const video = videoRef.current;
      if (video.videoWidth > 0) {
        if (canvas.width !== sampleW || canvas.height !== sampleH) {
          canvas.width = sampleW;
          canvas.height = sampleH;
          samplingCtxRef.current = null;
          return false;
        }
        drawShownPart(ctx, video);
      }
    } else if (mediaType === 'image' && imageRef.current) {
      // For static images, only redraw when the image, its size on screen or the resolution changes; cache pixel data
      const img = imageRef.current;
      if (img.naturalWidth > 0) {
        const cacheKey = `${imageLoadsRef.current}|${sampleW}x${sampleH}|${img.clientWidth}x${img.clientHeight}`;
        if (cacheKey !== cachedImageKeyRef.current || !cachedImageDataRef.current) {
          if (canvas.width !== sampleW || canvas.height !== sampleH) {
            canvas.width = sampleW;
            canvas.height = sampleH;
            samplingCtxRef.current = null;
            return false;
          }
          drawShownPart(ctx, img);
          cachedImageDataRef.current = ctx.getImageData(0, 0, sampleW, sampleH).data.slice();
          cachedImageKeyRef.current = cacheKey;
        }
      }
    }

    const currentW = canvas.width;
    const currentH = canvas.height;
    const n = SAMPLE_POINTS;

    // Increment scan time
    const now = performance.now();
    const deltaTime = (now - lastFrameTimeRef.current) / 1000;
    lastFrameTimeRef.current = now;

    let effectiveScanSpeed = scanSpeed;
    if (isScanSpeedSynced) {
      // Sync scan speed to BPM: 1.0 = 1 loop per 4 beats (standard bar)
      // We'll make scanSpeed a multiplier of this base sync
      effectiveScanSpeed = (bpm / 60) * 0.25 * scanSpeed;
    } else {
      // Maintain old behavior approximately (0.01 per frame at 60fps = 0.6 per second)
      effectiveScanSpeed = scanSpeed * 0.6;
    }

    scanTimeRef.current += ((step ? step.seconds : deltaTime) * effectiveScanSpeed);
    const t = scanTimeRef.current;

    // What can't be scheduled on the audio clock waits for the step to be heard.
    const whenHeard = (run: () => void) => { if (step) scannerClock.at(step.time, run); else run(); };
    whenHeard(() => { if (phaseRef.current) phaseRef.current.textContent = String(Math.floor(t)); });

    const newPoints: ScanPoint[] = [];

    // Use cached pixel data for static images; otherwise read from canvas
    const imageData = (mediaType === 'image' && cachedImageDataRef.current)
      ? cachedImageDataRef.current
      : ctx.getImageData(0, 0, currentW, currentH).data;

    // Precompute raw scan positions once — reused by both palette extraction and voice loop
    const rawX = scanXRef.current.positions(t, n, currentW, currentH, setFormulaXError);
    const rawY = scanYRef.current.positions(t, n, currentW, currentH, setFormulaYError);

    // Extract colors for auto palette — only do work on update frames
    if (visualColorMode === 'auto' && isPlaying && !isBouncing() && (step || autoPaletteFrameCountRef.current++ % 6 === 0)) {
      const newAutoPalette: string[] = [];
      for (let i = 0; i < voiceCount; i++) {
        const x = Math.floor(Math.max(0, Math.min(currentW - 1, rawX[pathPlace(i, voiceCount)])));
        const y = Math.floor(Math.max(0, Math.min(currentH - 1, rawY[pathPlace(i, voiceCount)])));
        const idx = (y * currentW + x) * 4;
        const compR = 255 - imageData[idx];
        const compG = 255 - imageData[idx + 1];
        const compB = 255 - imageData[idx + 2];
        newAutoPalette.push(`rgb(${compR}, ${compG}, ${compB})`);
      }
      autoPalette.set(newAutoPalette);
    }

    // Precompute constants outside the voice loop
    const mousePos = HAS_HOVER ? mousePosRef.current : null;
    const mouseRadius = currentW * 0.3;
    const mouseRadiusSq = mouseRadius * mouseRadius;
    const vizW = isLightMode ? 320 : 640;
    const vizH = isLightMode ? 180 : 360;
    const vizScaleX = vizW / currentW;
    const vizScaleY = vizH / currentH;

    // Evaluate formulas and sample
    // Light mode leaves out every other voice.
    const voiceStep = isLightMode && !scanner.rackPlaying() && voiceCount === 16 ? 2 : 1;
    const readings: (ScanReading | null)[] = new Array(SAMPLE_POINTS).fill(null);
    const pointOf: ScanPoint[] = []; // each voice's place on the picture
    for (let i = 0; i < SAMPLE_POINTS; i += voiceStep) {
      let x = rawX[pathPlace(Math.min(i, voiceCount - 1), voiceCount)];
      let y = rawY[pathPlace(Math.min(i, voiceCount - 1), voiceCount)];

      // Apply Mutation Offsets
      if (isEvolving) {
        x += mutationOffsetsRef.current[i].x * currentW * mutationAmount;
        y += mutationOffsetsRef.current[i].y * currentH * mutationAmount;
      }

      // Apply Scanner Transform (Center and Scale)
      x = (x - currentW/2) * scanScale + currentW * scanCenterX;
      y = (y - currentH/2) * scanScale + currentH * scanCenterY;

      // Apply Mouse Influence — use squared-distance check to avoid sqrt when out of range
      if (mousePos) {
        const dx = mousePos.x * currentW - x;
        const dy = mousePos.y * currentH - y;
        const distSq = dx * dx + dy * dy;
        if (distSq < mouseRadiusSq) {
          const force = (1 - Math.sqrt(distSq) / mouseRadius) * mouseInfluence;
          x += dx * force;
          y += dy * force;
        }
      }

      // Clamp to canvas bounds
      x = Math.max(0, Math.min(currentW - 1, x));
      y = Math.max(0, Math.min(currentH - 1, y));

      // Map to visual canvas coordinates (matching ScanningVisuals dimensions)
      if (i < voiceCount) newPoints.push(pointOf[i] = { x: x * vizScaleX, y: y * vizScaleY });
      if (!voicesOn[i]) continue;

      // Spatial averaging: sample area around scan point based on scanPointSize
      const sampleX = Math.floor(x);
      const sampleY = Math.floor(y);

      if (sampleX >= 0 && sampleX < currentW && sampleY >= 0 && sampleY < currentH) {
        let r: number, g: number, b: number;
        if (scanPointSize <= 1) {
          // Single pixel sampling (original behavior)
          const index = (sampleY * currentW + sampleX) * 4;
          r = imageData[index];
          g = imageData[index + 1];
          b = imageData[index + 2];
        } else {
          // Spatial averaging with stride — cap samples to ~25 max for performance
          const radius = Math.floor(scanPointSize / 2);
          const x0 = Math.max(0, sampleX - radius);
          const x1 = Math.min(currentW - 1, sampleX + radius);
          const y0 = Math.max(0, sampleY - radius);
          const y1 = Math.min(currentH - 1, sampleY + radius);
          const span = Math.max(x1 - x0, y1 - y0, 1);
          const stride = span > 5 ? Math.ceil(span / 5) : 1;
          let totalR = 0, totalG = 0, totalB = 0, count = 0;
          for (let py = y0; py <= y1; py += stride) {
            const rowBase = py * currentW;
            for (let px = x0; px <= x1; px += stride) {
              const idx = (rowBase + px) * 4;
              totalR += imageData[idx];
              totalG += imageData[idx + 1];
              totalB += imageData[idx + 2];
              count++;
            }
          }
          r = totalR / count;
          g = totalG / count;
          b = totalB / count;
        }
        readings[i] = { r, g, b, x: x / currentW, y: y / currentH };
      }
    }

    // The sound (src/audio/scanner.ts).
    const notes = scanner.scan(readings, settings, { at: step?.time, whenHeard, every: voiceStep });

    // Evolution drifts by the frame; a step makes up the 60ths of a second it covers.
    const evolveKeep = step ? Math.pow(0.95, step.seconds * 60) : 0.95;
    notes.forEach((note, i) => {
      if (!note) return;
      pointOf[i].freq = note.hz; // its name on the picture
      if (!isEvolving) return;
      const { x, y } = mutationOffsetsRef.current[i];
      mutationOffsetsRef.current[i] = {
        x: (x * evolveKeep) + (note.hue - 0.5) * 2 * (1 - evolveKeep),
        y: (y * evolveKeep) + (note.brightness - 0.5) * 2 * (1 - evolveKeep),
      };
    });
    whenHeard(() => { scanPointsRef.current = newPoints; });

    return true;
    };
    // A scan that throws is reported and skipped, on a frame or a step (PLAN item 2).
    let lastFault = '';
    const tryScan = (step?: ScannerStep): boolean => {
      try {
        return scan(step);
      } catch (e) {
        if (String(e) !== lastFault) console.error('Scan failed:', e);
        lastFault = String(e);
        return true;
      }
    };
    scanRef.current = tryScan;

    // One frame of the scanner. A bounce gives its own step: the time and length of its frame.
    const frame = (step?: ScannerStep) => {
      const now = audioContextRef.current?.currentTime ?? 0;
      scannerClock.flush(now);
      // The Step Sequencer's steps come from its own timer, below; after it is switched
      // off, its last step plays before the frames take the voices back.
      if (!synthParamsRef.current.isSequencerEnabled && !scannerClock.pending(now + ENVELOPE_LEAD) && !tryScan(step) && step) tryScan(step);
    };
    frameRef.current = frame;

    const updateSound = () => {
      if (!alive) return;
      // Asked for first, so nothing below can end the loop.
      requestRef.current = requestAnimationFrame(updateSound);
      if (!isBouncing()) frame();
    };

    // Start the loop
    requestRef.current = requestAnimationFrame(updateSound);
    // With a DAW in front of the page there are no frames, and the notes go on.
    const stopHidden = whileHidden(() => midi.sending, () => {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
      updateSound();
    });
    return () => {
      alive = false;
      stopHidden();
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Mount-only: all params read from synthParamsRef
}
