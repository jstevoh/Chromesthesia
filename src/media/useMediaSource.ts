// Manages media sources: toggling the webcam, syncing its stream, uploading files, and loading demos.
import type React from 'react';
import { type ChangeEvent, useEffect } from 'react';
import { openCamera } from '../audio/audioSession';
import type { Demo } from '../demos/demos';
import { trackMediaLoaded, trackWebcamActivated } from '../lib/analytics';
import { PATCHES } from '../presets';

type Props = {
  isWebcamActive: boolean;
  webcamStreamRef: React.RefObject<MediaStream | null>;
  setIsWebcamActive: React.Dispatch<React.SetStateAction<boolean>>;
  setIsWebcamReady: React.Dispatch<React.SetStateAction<boolean>>;
  setMediaType: React.Dispatch<React.SetStateAction<'image' | 'video'>>;
  setIsLoaded: React.Dispatch<React.SetStateAction<boolean>>;
  initAudio: () => Promise<void>;
  setIsPlaying: React.Dispatch<React.SetStateAction<boolean>>;
  samplingCtxRef: React.RefObject<CanvasRenderingContext2D | null>;
  webcamVideoRef: React.RefObject<HTMLVideoElement | null>;
  setVideoUrl: React.Dispatch<React.SetStateAction<string | null>>;
  setImage: React.Dispatch<React.SetStateAction<string | null>>;
  setVideoRange: React.Dispatch<React.SetStateAction<[number, number]>>;
  setScanTime: React.Dispatch<React.SetStateAction<number>>;
  scanTimeRef: React.RefObject<number>;
  applyPatch: (patchIdx: number) => void;
  setVisualPalette: React.Dispatch<React.SetStateAction<string[]>>;
  setIsSynthMatrixEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  setShowSettings: React.Dispatch<React.SetStateAction<boolean>>;
};

export function useMediaSource({
  isWebcamActive,
  webcamStreamRef,
  setIsWebcamActive,
  setIsWebcamReady,
  setMediaType,
  setIsLoaded,
  initAudio,
  setIsPlaying,
  samplingCtxRef,
  webcamVideoRef,
  setVideoUrl,
  setImage,
  setVideoRange,
  setScanTime,
  scanTimeRef,
  applyPatch,
  setVisualPalette,
  setIsSynthMatrixEnabled,
  setShowSettings,
}: Props) {
  const toggleWebcam = async () => {
    if (isWebcamActive) {
      if (webcamStreamRef.current) {
        webcamStreamRef.current.getTracks().forEach(track => track.stop());
        webcamStreamRef.current = null;
      }
      setIsWebcamActive(false);
      setIsWebcamReady(false);
      setMediaType('image');
      setIsLoaded(false);
    } else {
      // Start the audio inside the click: after the camera prompt the gesture is gone.
      void initAudio();
      try {
        const stream = await openCamera({ video: true, audio: false });
        webcamStreamRef.current = stream;

        // Don't clear existing media yet — keep it visible as underlay
        // until the webcam video fires onPlaying, then we clear it
        setMediaType('video'); // Treat webcam as video for sampling
        setIsWebcamActive(true);
        setIsWebcamReady(false); // Will be set true when video produces frames
        trackWebcamActivated();
        setIsLoaded(true);
        setIsPlaying(true);
        // Invalidate cached canvas context since media source is changing
        samplingCtxRef.current = null;
      } catch (err) {
        console.error("Error accessing webcam:", err);
        alert("Could not access webcam. Please check permissions.");
      }
    }
  };

  // Sync webcam stream to video element
  useEffect(() => {
    if (isWebcamActive && webcamStreamRef.current && webcamVideoRef.current) {
      webcamVideoRef.current.srcObject = webcamStreamRef.current;
      webcamVideoRef.current.play().catch(err => console.error("Webcam play error:", err));
    }
  }, [isWebcamActive]);

  // Handle Media Upload
  const handleMediaUpload = (e: ChangeEvent<HTMLInputElement>) => {
    // Start the audio here, while the gesture may still count (PLAN 8).
    void initAudio();
    if (isWebcamActive) {
      toggleWebcam();
    }
    const file = e.target.files?.[0];
    if (file) {
      const isVideo = file.type.startsWith('video/');
      // An address for the file, not its contents as text (PLAN 10).
      const result = URL.createObjectURL(file);
      if (isVideo) {
        setVideoUrl(result);
        setImage(null);
        setMediaType('video');
      } else {
        setImage(result);
        setVideoUrl(null);
        setMediaType('image');
      }
      setVideoRange([0, 100]);
      setScanTime(0);
      scanTimeRef.current = 0;
      // A video waits for Play (1.58); a picture is played at once if the player is on.
      if (isVideo) setIsPlaying(false);
      setIsLoaded(true);
      trackMediaLoaded(isVideo ? 'video' : 'image', 'upload');
    }
  };

  // One of the pictures or videos the app ships with (src/demos), and the patch made for it.
  const showDemo = (demo: Demo, url: string) => {
    if (isWebcamActive) void toggleWebcam();
    setImage(demo.clip ? null : url);
    setVideoUrl(demo.clip ? url : null);
    setMediaType(demo.clip ? 'video' : 'image');
    setVideoRange([0, 100]);
    applyPatch(PATCHES.findIndex(p => p.name === demo.patch));
    setVisualPalette(demo.palette);
    setScanTime(0);
    scanTimeRef.current = 0;
    setIsLoaded(true);
    setIsSynthMatrixEnabled(true);
    setIsPlaying(true);
    // The panel covers a phone's whole screen; step aside to show the picture.
    if (window.innerWidth < 640) setShowSettings(false);
    trackMediaLoaded(demo.clip ? 'video' : 'image', 'demo');
  };

  return { toggleWebcam, handleMediaUpload, showDemo };
}
