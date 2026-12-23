// The sound of videos (PLAN item 10, roadmap 1.10).
//
// A <video> plays straight to the speakers until it has a MediaElementSource, and an
// element can only ever be given one. React makes a new element each time a video is
// shown again, so the source is kept per element, not once for the app.

const sources = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>();

/**
 * Sends the element's sound to `target` and nowhere else. Returns a function that
 * disconnects it, for when the target changes or the element goes away. `level` undoes a
 * patch's trim (levels.ts), which is set for the patch's own notes.
 */
export function routeVideoSound(ctx: AudioContext, el: HTMLMediaElement, target: AudioNode, level = 1): () => void {
  let source = sources.get(el);
  if (!source) {
    source = ctx.createMediaElementSource(el);
    sources.set(el, source);
  }
  source.disconnect();
  const gain = ctx.createGain();
  gain.gain.value = level;
  source.connect(gain).connect(target);
  el.muted = false;
  return () => { source.disconnect(); gain.disconnect(); };
}
