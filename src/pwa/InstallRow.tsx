import { Download } from 'lucide-react';
import { install, useInstallWay } from './install';

/** In the guide: how to put the app on this device. */
export function InstallRow() {
  const way = useInstallWay();
  if (!way) return null;
  return (
    <div data-testid="install" className="glass-dark rounded-3xl p-6 mb-8 border border-white/5 flex flex-col sm:flex-row sm:items-center gap-4">
      <div className="flex-1">
        <h3 className="text-lg font-black uppercase tracking-tighter text-white">Install it</h3>
        <p className="text-sm text-white/70 leading-relaxed">
          It opens in its own window and plays without internet.
          {way === 'iphone' && ' Tap Share in your browser, then Add to Home Screen.'}
          {way === 'mac-safari' && ' In the File menu, choose Add to Dock.'}
        </p>
      </div>
      {way === 'button' && (
        <button type="button" onClick={() => { void install(); }} className="min-h-11 px-5 flex items-center justify-center gap-2 rounded-full bg-lit hover:bg-emerald-600 text-sm font-semibold text-white transition-colors">
          <Download className="w-4 h-4" /> Install
        </button>
      )}
    </div>
  );
}
