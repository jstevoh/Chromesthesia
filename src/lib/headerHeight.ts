/**
 * Keeps the CSS variable --header-h equal to the bottom edge of the page's
 * <header>, so panels can open below it and the module buttons stay in reach.
 * The header wraps to two or three rows on narrower screens, so a fixed
 * offset would cover it. Returns a function that stops watching.
 */
export function watchHeaderHeight(root: HTMLElement = document.documentElement): () => void {
  let header: HTMLElement | null = null;
  const set = () => {
    header = header?.isConnected ? header : document.querySelector('header');
    if (header) {
      // Layout box, not getBoundingClientRect: the header bobs with a transform.
      let top = 0;
      for (let e: HTMLElement | null = header; e; e = e.offsetParent as HTMLElement | null) top += e.offsetTop;
      root.style.setProperty('--header-h', `${Math.ceil(top + header.offsetHeight)}px`);
    }
  };
  set();
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(set) : null;
  if (header && ro) ro.observe(header);
  window.addEventListener('resize', set);
  return () => { ro?.disconnect(); window.removeEventListener('resize', set); };
}
