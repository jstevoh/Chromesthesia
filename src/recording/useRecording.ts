// Starts and stops audio and video recording, handling screen or canvas capture, timers, and downloads.
import type React from 'react';
import { type MasterBus } from '../audio/masterBus';
import { startMediaCapture } from '../audio/mediaCapture';
import { downloadRecording, type RecordingFormat } from '../audio/recordingFormats';
import { startWavCapture, type Capture } from '../audio/wavCapture';
import { rescueTake } from '../crash/rescuedTake';
import { trackRecordingStart, trackRecordingComplete } from '../lib/analytics';
import { type LiveValue } from '../live/liveValue';

type Props = {
  startingCaptureRef: React.RefObject<boolean>;
  audioStreamDestRef: React.RefObject<MediaStreamAudioDestinationNode | null>;
  initAudio: () => Promise<void>;
  setRecordingProblem: React.Dispatch<React.SetStateAction<string | null>>;
  recordingElapsed: LiveValue<number>;
  recordingFormat: RecordingFormat | undefined;
  recordingFailed: (problem: string, err?: unknown) => void;
  recordingMode: 'audio' | 'video' | 'both';
  recordingCapture: 'visualization' | 'full';
  getRecordingDimensions: (res: '720p' | '1080p' | '1440p' | '4k' | '1080v' | '1440v') => { w: number; h: number };
  recordingResolution: '720p' | '1080p' | '1440p' | '4k' | '1080v' | '1440v';
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  recordingQuality: 'studio' | 'high' | 'medium' | 'low';
  recordingStartTimeRef: React.RefObject<number>;
  recordingTimerRef: React.RefObject<ReturnType<typeof setInterval> | null>;
  captureRef: React.RefObject<Capture | null>;
  setIsRecording: React.Dispatch<React.SetStateAction<boolean>>;
  setRecordingFrame: React.Dispatch<React.SetStateAction<{ w: number; h: number } | null>>;
  audioContextRef: React.RefObject<AudioContext | null>;
  masterBusRef: React.RefObject<MasterBus | null>;
  isPlaying: boolean;
  setIsPlaying: React.Dispatch<React.SetStateAction<boolean>>;
};

export function useRecording({
  startingCaptureRef,
  audioStreamDestRef,
  initAudio,
  setRecordingProblem,
  recordingElapsed,
  recordingFormat,
  recordingFailed,
  recordingMode,
  recordingCapture,
  getRecordingDimensions,
  recordingResolution,
  canvasRef,
  recordingQuality,
  recordingStartTimeRef,
  recordingTimerRef,
  captureRef,
  setIsRecording,
  setRecordingFrame,
  audioContextRef,
  masterBusRef,
  isPlaying,
  setIsPlaying,
}: Props) {
  const startRecording = async () => {
    if (startingCaptureRef.current) return; // a second tap while the first is loading
    if (!audioStreamDestRef.current) {
      initAudio();
    }

    setRecordingProblem(null);
    recordingElapsed.set(0);
    if (!recordingFormat) {
      recordingFailed("This browser can't record this. Try Audio, or another browser.");
      return;
    }

    let stream: MediaStream;
    const isVideo = recordingMode === 'video' || recordingMode === 'both';
    const isAudio = recordingMode === 'audio' || recordingMode === 'both';
    const isFullCapture = recordingCapture === 'full';
    const { w: recW, h: recH } = getRecordingDimensions(recordingResolution);

    if (isVideo) {
      if (isFullCapture) {
        // Full interface capture via getDisplayMedia (screen capture)
        try {
          const displayStream = await navigator.mediaDevices.getDisplayMedia({
            video: { width: { ideal: recW }, height: { ideal: recH }, frameRate: { ideal: 30 } },
            audio: false
          });
          const tracks = [...displayStream.getTracks()];
          // Mix in our audio
          if (isAudio && audioStreamDestRef.current) {
            tracks.push(...audioStreamDestRef.current.stream.getTracks());
          }
          stream = new MediaStream(tracks);
          // Stop recording if user cancels the screen share
          displayStream.getVideoTracks()[0].addEventListener('ended', () => {
            stopRecording();
          });
        } catch (err) {
          console.error("Screen capture denied:", err);
          return;
        }
      } else if (canvasRef.current) {
        // Visualization-only: set canvas to chosen resolution
        canvasRef.current.width = recW;
        canvasRef.current.height = recH;
        const canvasStream = canvasRef.current.captureStream(30);
        const tracks = [...canvasStream.getTracks()];
        if (isAudio && audioStreamDestRef.current) {
          tracks.push(...audioStreamDestRef.current.stream.getTracks());
        }
        stream = new MediaStream(tracks);
      } else {
        stream = audioStreamDestRef.current!.stream;
      }
    } else {
      stream = audioStreamDestRef.current!.stream;
    }

    // Bitrate settings based on quality
    let audioBitrate = 320000;
    let videoBitrate = 5000000;

    switch (recordingQuality) {
      case 'studio':
        audioBitrate = 510000; // the most Opus takes
        videoBitrate = 15000000;
        break;
      case 'high':
        audioBitrate = 320000;
        videoBitrate = 8000000;
        break;
      case 'medium':
        audioBitrate = 192000;
        videoBitrate = 4000000;
        break;
      case 'low':
        audioBitrate = 96000;
        videoBitrate = 1500000;
        break;
    }

    const startTimer = () => {
      recordingStartTimeRef.current = Date.now();
      recordingTimerRef.current = setInterval(() => {
        recordingElapsed.set(Math.floor((Date.now() - recordingStartTimeRef.current) / 1000));
      }, 1000);
    };

    const stopTimer = () => {
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
      }
    };

    // Every recording ends here, however it was made.
    const finish = (file: Blob) => {
      stopTimer();
      captureRef.current = null;
      setIsRecording(false);
      setRecordingFrame(null);
      recordingElapsed.set(0);
      // Stop any display media tracks
      stream.getTracks().forEach(t => { if (t.readyState === 'live' && t.kind === 'video') t.stop(); });
      if (file.size > 0) {
        downloadRecording(file);
        rescueTake(file);
      } else recordingFailed('The browser recorded nothing. Try another format.');
    };

    startingCaptureRef.current = true;
    try {
      captureRef.current = recordingFormat.mimeType === null
        ? await startWavCapture(audioContextRef.current!, masterBusRef.current!.output, finish)
        : startMediaCapture(stream, {
            mimeType: recordingFormat.mimeType,
            audioBitsPerSecond: audioBitrate,
            videoBitsPerSecond: videoBitrate,
          }, finish);
      if (!isPlaying) setIsPlaying(true);
      setIsRecording(true);
      setRecordingFrame(isVideo && !isFullCapture ? { w: recW, h: recH } : null);
      trackRecordingStart(recordingMode, recordingQuality, recordingResolution, recordingCapture);
      startTimer();
    } catch (err) {
      stream.getVideoTracks().forEach(t => t.stop());
      recordingFailed('Recording could not start. Try another format.', err);
    } finally {
      startingCaptureRef.current = false;
    }
  };

  const stopRecording = () => {
    trackRecordingComplete(recordingElapsed.get(), recordingMode);
    captureRef.current?.stop();
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
  };

  return { startRecording, stopRecording };
}
