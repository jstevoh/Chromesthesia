import { useEffect, useRef } from 'react';
import { useIsPresent } from 'motion/react';

type Open = { el: HTMLElement; opener: HTMLElement | null };
/** The panels on screen, oldest first. */
const open: Open[] = [];

const FOCUSABLE = 'a[href], button:not(:disabled), select:not(:disabled), textarea:not(:disabled), input:not(:disabled, [type=hidden]), [tabindex="0"]';
const coversScreen = (el: HTMLElement) => getComputedStyle(el).position === 'fixed' && el.offsetWidth >= window.innerWidth && el.offsetHeight >= window.innerHeight;

/** First child of a panel (PLAN 29). Focus moves into the panel when it opens and back to
 *  the button that opened it when it closes; Escape closes it. On a phone, where a panel
 *  covers the page, Tab and a screen reader stay inside it. */
export function PanelKeys({ onClose }: { onClose: () => void }) {
  const mark = useRef<HTMLSpanElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const present = useIsPresent(); // false while it slides away

  useEffect(() => {
    const el = mark.current?.parentElement;
    if (!el || !present) return;
    const from = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    // Perf opens five panels side by side: the first takes the focus, the rest leave it there.
    const beside = !coversScreen(el) && open.find(p => p.el.contains(from));
    const me: Open = { el, opener: beside ? beside.opener : from };
    open.push(me);
    if (!beside) el.focus({ preventScroll: true });

    const setModal = () => { if (coversScreen(el)) el.setAttribute('aria-modal', 'true'); else el.removeAttribute('aria-modal'); };
    setModal();
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || document.querySelector('dialog[open]')) return;
      const active = document.activeElement;
      if (e.key === 'Escape' && (open.find(p => p.el.contains(active)) ?? open[open.length - 1]) === me) {
        e.preventDefault();
        close.current();
      }
      if (e.key === 'Tab' && el.contains(active) && coversScreen(el)) {
        const stops = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(s => s.offsetParent !== null);
        const last = stops[stops.length - 1];
        if (e.shiftKey ? active === stops[0] || active === el : active === last) {
          e.preventDefault();
          (e.shiftKey ? last : stops[0])?.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', setModal);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', setModal);
      open.splice(open.indexOf(me), 1);
      const active = document.activeElement;
      if ((!active || active === document.body || el.contains(active)) && me.opener?.isConnected) me.opener.focus({ preventScroll: true });
    };
  }, [present]);

  return <span ref={mark} hidden />;
}
