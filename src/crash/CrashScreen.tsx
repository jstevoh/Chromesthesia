import { useState } from 'react';
import { crashReport } from './crashLog';

const BUTTON = 'min-h-12 px-5 rounded-lg text-base font-semibold cursor-pointer transition-colors';

/** What is left when the app has crashed. It uses nothing of the app's, which may be what broke. */
export function CrashScreen() {
  const [copied, setCopied] = useState<'no' | 'yes' | 'refused'>('no');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(crashReport());
      setCopied('yes');
    } catch {
      setCopied('refused');
    }
  };
  return (
    <main data-testid="crash-screen" role="alert" className="min-h-dvh flex flex-col items-center justify-center gap-6 p-6 bg-bg text-text text-center font-sans">
      <img src="/icon.svg" alt="" className="w-20 h-20" />
      <div className="max-w-sm flex flex-col gap-3">
        <h1 className="text-2xl font-semibold">Chromesthesia stopped</h1>
        <p className="text-base leading-relaxed text-muted">Something went wrong, so the sound is off. Reload to start again. You will need to open your picture and set up your sound again.</p>
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        <button type="button" onClick={() => window.location.reload()} className={`${BUTTON} bg-lit hover:bg-emerald-600 text-white`}>Reload</button>
        <button type="button" onClick={copy} className={`${BUTTON} bg-elevated hover:bg-hover border border-border-strong text-text`}>{copied === 'yes' ? 'Copied' : 'Copy details'}</button>
      </div>
      {copied === 'refused'
        ? <textarea readOnly aria-label="Crash details" value={crashReport()} onFocus={(e) => e.currentTarget.select()} className="w-full max-w-sm h-40 p-3 rounded-lg bg-surface border border-border-strong text-left text-xs font-mono text-muted" />
        : <p className="max-w-sm text-sm text-muted">The details say what broke. They stay in this browser unless you copy them.</p>}
    </main>
  );
}
