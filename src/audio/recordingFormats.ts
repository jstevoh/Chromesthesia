// What this browser can record, and what to call it (PLAN 9).
//
// MediaRecorder makes different files in different browsers: Chrome WebM and MP4, Firefox
// WebM and Ogg, Safari MP4 (and WebM from 18.4). None makes MP3, FLAC or WAV. So the
// panel offers only what isTypeSupported() says yes to, each named for its container and
// codec, and a file's extension comes from the type the recorder reports, never from the
// button. WAV is made by the app itself (wavCapture.ts).

export type RecordingFormat = {
  id: string;
  label: string;
  /** The MIME type to ask MediaRecorder for; null is the app's own WAV writer. */
  mimeType: string | null;
};
type Supports = (mimeType: string) => boolean;
type Candidate = { id: string; label: string; mimeType: string };

const browserSupports: Supports = (t) =>
  typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t);
const browserHasWorklet = () => typeof AudioWorkletNode !== 'undefined';

/** The first supported candidate for each id, in order. */
function firstOfEach(list: Candidate[], supports: Supports): RecordingFormat[] {
  const out: RecordingFormat[] = [];
  for (const c of list) if (!out.some(o => o.id === c.id) && supports(c.mimeType)) out.push(c);
  return out;
}

export function audioFormats(supports: Supports = browserSupports, hasWorklet = browserHasWorklet()): RecordingFormat[] {
  const made = firstOfEach([
    { id: 'm4a', label: 'M4A (AAC)', mimeType: 'audio/mp4;codecs=mp4a.40.2' },
    { id: 'webm', label: 'WebM (Opus)', mimeType: 'audio/webm;codecs=opus' },
    { id: 'ogg', label: 'Ogg (Opus)', mimeType: 'audio/ogg;codecs=opus' },
  ], supports);
  return hasWorklet ? [{ id: 'wav', label: 'WAV (24-bit)', mimeType: null }, ...made] : made;
}

/** Codecs are named for the tracks there are: Firefox refuses a list that leaves one out. */
export function videoFormats(withSound: boolean, supports: Supports = browserSupports): RecordingFormat[] {
  const webm = (v: string) => `video/webm;codecs=${v}${withSound ? ',opus' : ''}`;
  const list: Candidate[] = [
    { id: 'webm', label: 'WebM (VP9)', mimeType: webm('vp9') },
    { id: 'webm', label: 'WebM (VP8)', mimeType: webm('vp8') },
    ...(withSound ? [
      { id: 'mp4', label: 'MP4 (H.264)', mimeType: 'video/mp4;codecs=avc1,mp4a.40.2' },
      // Chromium without an AAC encoder, as on Linux.
      { id: 'mp4', label: 'MP4 (H.264, Opus)', mimeType: 'video/mp4;codecs=avc1,opus' },
    ] : [{ id: 'mp4', label: 'MP4 (H.264)', mimeType: 'video/mp4;codecs=avc1' }]),
  ];
  const found = firstOfEach(list, supports);
  if (found.length) return found;
  // A browser that names no codecs still gets a recording, called only what it is.
  return firstOfEach([
    { id: 'mp4', label: 'MP4', mimeType: 'video/mp4' },
    { id: 'webm', label: 'WebM', mimeType: 'video/webm' },
  ], supports);
}

/** The chosen format, or the first one offered if this browser lacks it. */
export function pickFormat(formats: RecordingFormat[], id: string): RecordingFormat | undefined {
  return formats.find(f => f.id === id) ?? formats[0];
}

const EXTENSIONS: Record<string, string> = {
  'audio/wav': 'wav', 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a',
  'video/webm': 'webm', 'video/mp4': 'mp4', 'video/x-matroska': 'mkv', 'audio/x-matroska': 'mka',
};

/** The file extension for a recorder's reported type, codecs and all. */
export function extensionFor(mimeType: string): string {
  const type = mimeType.split(';')[0].trim().toLowerCase();
  return EXTENSIONS[type] ?? (type.split('/')[1] || 'bin').replace(/^x-/, '');
}

/**
 * How long a download's URL stays valid. Safari reads the blob after the click returns,
 * and on iOS only once the player has answered "Do you want to download?", so revoking it
 * straight away loses the file (WebKit bug 211234).
 */
export const DOWNLOAD_URL_MS = 5 * 60 * 1000;

export const recordingName = (blob: Blob) => `chromesthesia-export-${Date.now()}.${extensionFor(blob.type)}`;

export const downloadRecording = (blob: Blob): void => downloadFile(blob, recordingName(blob));

export function downloadFile(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_URL_MS);
}
