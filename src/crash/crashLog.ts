// The last few crashes, kept in this browser only (roadmap 1.24). A crash report is useless
// without what was thrown and where, and by the time anyone asks, the page has been reloaded.
// Nothing in here may throw: it runs when something already has.
import { trackCrash } from '../lib/analytics';

/** render: the app went down. error, promise: something failed outside a render, and it stayed up. */
export type CrashKind = 'render' | 'error' | 'promise';

export type Crash = {
  kind: CrashKind;
  /** The error's name and message. */
  message: string;
  /** Its stack, then the components it was in. */
  where: string;
  /** When it last happened, as an ISO time. */
  at: string;
  /** How many times in a row, counted up to MAX_TIMES. */
  times: number;
  browser: string;
};

const KEY = 'chromesthesia.crashLog';
const KEPT = 5;
const MAX_MESSAGE = 300;
const MAX_WHERE = 1500;
// An error in an animation loop comes sixty times a second; stop counting it after this many.
const MAX_TIMES = 50;

// Newest first. In memory too, so the crash screen has its details when storage is refused.
let log: Crash[] | null = null;

export function readCrashes(): Crash[] {
  if (log) return log;
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    log = Array.isArray(kept) ? kept.slice(0, KEPT) : [];
  } catch {
    log = [];
  }
  return log;
}

function describe(thrown: unknown): { name: string; message: string; stack: string } {
  try {
    if (thrown instanceof Error) return { name: thrown.name, message: `${thrown.name}: ${thrown.message}`, stack: thrown.stack ?? '' };
    return { name: 'NotAnError', message: String(thrown), stack: '' };
  } catch {
    return { name: 'NotAnError', message: 'Something that cannot be described was thrown', stack: '' };
  }
}

export function recordCrash(kind: CrashKind, thrown: unknown, components = ''): void {
  const { name, message, stack } = describe(thrown);
  const crash: Crash = {
    kind,
    message: message.slice(0, MAX_MESSAGE),
    where: `${stack.slice(0, MAX_WHERE)}\n${components.trim().slice(0, MAX_WHERE)}`.trim(),
    at: new Date().toISOString(),
    times: 1,
    browser: navigator.userAgent,
  };
  const [last, ...older] = readCrashes();
  if (last && last.kind === crash.kind && last.message === crash.message) {
    if (last.times >= MAX_TIMES) return;
    log = [{ ...crash, times: last.times + 1 }, ...older];
  } else {
    log = [crash, ...readCrashes()].slice(0, KEPT);
    trackCrash(kind, name);
  }
  try { localStorage.setItem(KEY, JSON.stringify(log)); } catch { /* refused or full: memory has it */ }
}

/** The log as text to paste into a message. */
export function crashReport(): string {
  return readCrashes()
    .map((c) => `${c.at} ${c.kind}${c.times > 1 ? ` x${c.times}` : ''}\n${c.message}\n${c.where}\n${c.browser}`)
    .join('\n\n');
}

/** Logs what fails outside a render: the scan loop, a timer, a promise nobody caught. */
export function watchForErrors(): void {
  // No error object means a ResizeObserver notice or another site's script: nothing to log.
  window.addEventListener('error', (e) => { if (e.error) recordCrash('error', e.error); });
  window.addEventListener('unhandledrejection', (e) => {
    // A play() cut short by a new picture is normal.
    if (e.reason instanceof DOMException && e.reason.name === 'AbortError') return;
    recordCrash('promise', e.reason);
  });
}
