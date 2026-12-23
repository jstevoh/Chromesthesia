// Which key presses belong to the control in focus, and which to the app (PLAN 29).
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';

// A clicked button keeps the focus, and Space after a click has always been play and stop.
// Only a button reached by keyboard keeps its own Space.
let byPointer = false;
window.addEventListener('pointerdown', () => { byPointer = true; }, true);
window.addEventListener('keydown', (e) => { if (e.key === 'Tab' || e.key.startsWith('Arrow')) byPointer = false; }, true);
// A control already half in view is left there by the browser, its other half cut off.
window.addEventListener('focusin', (e) => { if (!byPointer && e.target instanceof Element && !e.target.matches('[tabindex="-1"]')) e.target.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });

/** True when the key means something to the focused control, so app shortcuts leave it alone. */
export function keyIsTaken(e: KeyboardEvent): boolean {
  const el = document.activeElement;
  if (!el) return false;
  if (el.matches('input, select, textarea, [contenteditable]')) return true;
  return e.code === 'Space' && !byPointer && el.matches('button, summary, [role=button]');
}

/** Makes something that isn't a <button> act as one for the keyboard and screen readers. */
export const asButton = (press: () => void) => ({
  role: 'button' as const,
  tabIndex: 0,
  onClick: press,
  onKeyDown: (e: ReactKeyboardEvent) => {
    if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    press();
  },
});

/** For a control that acts on mouse down: a click with no mouse in it (Enter, Space) does the same. */
export const pressByKey = (e: { detail: number; shiftKey: boolean; currentTarget: Element }) => {
  if (e.detail === 0) e.currentTarget.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, shiftKey: e.shiftKey }));
};
