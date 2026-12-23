import { FORMAT_VERSION, PATCH, readFields, type Patch } from './patchFormat';
import { ScanFormula } from '../lib/scanFormula';

// A patch as a file (roadmap 1.28): the saved format (1.27) with a name and, if the player
// asks for it, the picture. It may come from anyone, so nothing in it is used unread: size
// first, then every field through its reader, the formulas through the scanner's own trial,
// and the picture only as JPEG data.

export interface OpenedPatch {
  name: string;
  patch: Partial<Patch>;
  picture: string | null;
  /** How many of its settings made no sense to this build and were left out. */
  skipped: number;
}
export type Opened = OpenedPatch | { problem: string };

export const MAX_FILE_BYTES = 4 * 1024 * 1024;
export const MAX_NAME = 60;
const PICTURE = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/;
const PICTURE_EDGE = 1280;

/** A name fit to show and to save under: no control or direction-changing characters. */
export const cleanName = (name: unknown): string => typeof name === 'string'
  ? [...name.slice(0, 1000).replace(/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/gu, ' ').replace(/\s+/g, ' ').trim()].slice(0, MAX_NAME).join('').trim() : '';

/** `spaced` is for a file, so a person can read it. */
export const writePatch = (name: string, patch: Patch, picture: string | null = null, spaced = false): string =>
  JSON.stringify({ app: 'chromesthesia', version: FORMAT_VERSION, name: cleanName(name), data: patch, ...(picture && { picture }) }, null, spaced ? 1 : 0);

const formulaWorks = (text: string) => new ScanFormula(() => 0).set(text) === null;

export function readPatch(text: string): Opened {
  if (text.length > MAX_FILE_BYTES) return { problem: 'That file is too big to be a patch.' };
  try { return readPatchObject(JSON.parse(text)); } catch { return readPatchObject(null); }
}

/** The same for one already parsed, from the player's list or a link. */
export function readPatchObject(file: any): Opened {
  if (file?.app !== 'chromesthesia' || typeof file.data !== 'object' || file.data === null) return { problem: "That isn't a Chromesthesia patch." };
  if (file.version !== FORMAT_VERSION) return { problem: 'That patch was made by a different version of Chromesthesia. Reload the page to get the newest one, then try again.' };
  const patch = readFields(PATCH, file.data);
  for (const k of ['formulaX', 'formulaY'] as const) if (patch[k] !== undefined && !formulaWorks(patch[k])) delete patch[k];
  const read = Object.keys(patch).length;
  if (!read) return { problem: 'That patch has no settings this version can use.' };
  return {
    name: cleanName(file.name) || 'Untitled',
    patch,
    picture: typeof file.picture === 'string' && PICTURE.test(file.picture) ? file.picture : null,
    skipped: Object.keys(file.data).length - read,
  };
}

/** "Night Drive" becomes `Night Drive.chromesthesia.json`, without what file systems refuse. */
export const patchFileName = (name: string): string =>
  `${cleanName(name).replace(/[\\/:*?"<>|]/g, '-').replace(/^\.+/, '') || 'patch'}.chromesthesia.json`;

/** The picture on screen as a JPEG small enough to send, or null if it can't be read. */
export function pictureData(img: HTMLImageElement | null): string | null {
  if (!img?.naturalWidth) return null;
  const scale = Math.min(1, PICTURE_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  try {
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL('image/jpeg', 0.88);
    return PICTURE.test(url) ? url : null;
  } catch { return null; }
}
