// The looks of Visual Settings > Filters (PLAN 10). One list for the menu, the visuals'
// evolution and the CSS, so none of them can name a look the others don't have.
// They change what is on screen only: the scan points read the media itself.

export const BACKGROUND_FILTERS = [
  { id: 'none', label: 'Clean', css: 'brightness(0.7)' },
  { id: 'lens-flare', label: 'Lens Flare', css: 'brightness(0.9) contrast(1.1) saturate(1.2)' },
  { id: 'trippy', label: 'Psychedelic', css: 'hue-rotate(45deg) saturate(2) brightness(0.8)' },
  { id: 'subtle-blur', label: 'Soft Focus', css: 'blur(2px) brightness(0.7)' },
  { id: 'high-contrast', label: 'Noir', css: 'contrast(1.5) brightness(0.6) saturate(0.5)' },
  { id: 'dreamy', label: 'Dreamy', css: 'brightness(0.8) saturate(1.2) sepia(0.2) blur(1px)' },
] as const;

export type BackgroundFilterId = (typeof BACKGROUND_FILTERS)[number]['id'];

const WEBCAM_CLEAN = 'brightness(0.9)'; // the webcam is shown brighter than a picture

export function backgroundFilterCss(id: BackgroundFilterId, source: 'media' | 'webcam' = 'media'): string {
  if (id === 'none' && source === 'webcam') return WEBCAM_CLEAN;
  return BACKGROUND_FILTERS.find(f => f.id === id)!.css;
}
