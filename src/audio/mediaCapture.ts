// Compressed recording through MediaRecorder (PLAN 9). The file's type is the one the
// recorder reports, which is not always the one it was asked for.
import type { Capture } from './wavCapture';

/**
 * Record `stream` until stop(), then hand over the file. If the browser refuses the
 * options it is asked again with none, and records its own default; if it refuses that
 * too, this throws.
 */
export function startMediaCapture(stream: MediaStream, options: MediaRecorderOptions, onDone: (file: Blob) => void): Capture {
  const start = (opts?: MediaRecorderOptions): Capture => {
    const recorder = new MediaRecorder(stream, opts);
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
    recorder.onstop = () => {
      const kind = stream.getVideoTracks().length ? 'video' : 'audio';
      onDone(new Blob(chunks, { type: recorder.mimeType || chunks[0]?.type || `${kind}/webm` }));
    };
    recorder.start(1000); // 1 s chunks
    return { stop: () => { if (recorder.state !== 'inactive') recorder.stop(); } };
  };
  try {
    return start(options);
  } catch (err) {
    console.error('Recorder refused its options, using the browser default:', err);
    return start();
  }
}
