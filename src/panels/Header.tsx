// The top bar with transport controls, volume, phase readout, and panel toggles.
import React from 'react';
import { motion } from 'motion/react';
import {
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  Settings2,
  Activity,
  Sparkles,
  Zap,
  Layers,
  Circle,
  Sliders,
  Square,
  XCircle,
  Eye,
  LibraryBig,
} from 'lucide-react';
import { type Tab } from '../browser/catalogue';
import { type LiveValue } from '../live/liveValue';
import { RecordingClock } from '../live/LiveParts';
import { trackPlaybackStart, trackPlaybackStop, trackPanelOpen } from '../lib/analytics';

type Props = {
  initAudio: () => Promise<void>;
  isPlaying: boolean;
  isDroneEnabled: boolean;
  isSequencerEnabled: boolean;
  setIsPlaying: React.Dispatch<React.SetStateAction<boolean>>;
  handleReset: () => void;
  isRecording: boolean;
  stopRecording: () => void;
  startRecording: () => Promise<void>;
  recordingElapsed: LiveValue<number>;
  formatRecordingTime: (seconds: number) => string;
  showRecordingSettings: boolean;
  setShowRecordingSettings: React.Dispatch<React.SetStateAction<boolean>>;
  isMuted: boolean;
  volume: number;
  setIsMuted: React.Dispatch<React.SetStateAction<boolean>>;
  setVolume: React.Dispatch<React.SetStateAction<number>>;
  visualizerCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  phaseRef: React.RefObject<HTMLSpanElement | null>;
  scanTime: number;
  browsing: Tab | null;
  browse: (tab: Tab) => void;
  lastTabRef: React.RefObject<Tab>;
  setBrowsing: React.Dispatch<React.SetStateAction<Tab | null>>;
  isSynthMatrixEnabled: boolean;
  showSettings: boolean;
  setIsSynthMatrixEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  makeRoom: () => void;
  setShowSettings: React.Dispatch<React.SetStateAction<boolean>>;
  showDroneModule: boolean;
  setIsDroneEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  setIsDroneSequencerEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  setShowDroneModule: React.Dispatch<React.SetStateAction<boolean>>;
  isDroneSequencerEnabled: boolean;
  showSequencerModule: boolean;
  setShowSequencerModule: React.Dispatch<React.SetStateAction<boolean>>;
  showVisualsModule: boolean;
  setIsVisualsEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  isVisualsEnabled: boolean;
  setShowVisualsModule: React.Dispatch<React.SetStateAction<boolean>>;
  setIsPerfLayoutChosen: React.Dispatch<React.SetStateAction<boolean>>;
  setShowMixer: React.Dispatch<React.SetStateAction<boolean>>;
  isPerformanceMode: boolean;
  closeAllPanels: () => void;
  showMixer: boolean;
};

export function Header({
  initAudio,
  isPlaying,
  isDroneEnabled,
  isSequencerEnabled,
  setIsPlaying,
  handleReset,
  isRecording,
  stopRecording,
  startRecording,
  recordingElapsed,
  formatRecordingTime,
  showRecordingSettings,
  setShowRecordingSettings,
  isMuted,
  volume,
  setIsMuted,
  setVolume,
  visualizerCanvasRef,
  phaseRef,
  scanTime,
  browsing,
  browse,
  lastTabRef,
  setBrowsing,
  isSynthMatrixEnabled,
  showSettings,
  setIsSynthMatrixEnabled,
  makeRoom,
  setShowSettings,
  showDroneModule,
  setIsDroneEnabled,
  setIsDroneSequencerEnabled,
  setShowDroneModule,
  isDroneSequencerEnabled,
  showSequencerModule,
  setShowSequencerModule,
  showVisualsModule,
  setIsVisualsEnabled,
  isVisualsEnabled,
  setShowVisualsModule,
  setIsPerfLayoutChosen,
  setShowMixer,
  isPerformanceMode,
  closeAllPanels,
  showMixer,
}: Props) {
  return (
    <header
      className="app-header px-4 py-2 flex flex-col lg:flex-row justify-between items-center gap-3 border-b border-white/10 bg-[#0f172a]/80 backdrop-blur-xl z-20 relative"
    >
      <div className="flex items-center gap-3 w-full lg:w-auto justify-between lg:justify-start">
        <div className="flex items-center gap-2.5">
          <img src="/icon.svg" alt="" width={36} height={36} className="w-9 h-9 shrink-0" />
          <div>
            <h1 className="text-lg font-black tracking-tighter uppercase text-white leading-none">Chromesthesia</h1>
            <p className="text-[10px] text-white/40 uppercase tracking-[0.4em] font-bold mt-0.5">Optical Synthesizer</p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-center lg:justify-end gap-2 sm:gap-3 w-full lg:w-auto">
        {/* Streamlined Global Bar */}
        <div className="transport flex items-center gap-1 bg-white/5 p-1 rounded-xl border border-white/10 shadow-inner">
          <div className="flex items-center gap-1.5 px-1.5">
            <button 
              onClick={async () => {
                await initAudio();
                if (!isPlaying) {
                  trackPlaybackStart({ synthMatrix: true, drone: isDroneEnabled, sequencer: isSequencerEnabled });
                } else {
                  trackPlaybackStop();
                }
                setIsPlaying(!isPlaying);
              }}
              className={`w-8 h-8 rounded-full flex items-center justify-center transition-all duration-300 ${
                isPlaying
                  ? 'bg-pedal-accent text-white shadow-[0_0_12px_rgba(255,59,48,0.4)]'
                  : 'bg-white/10 text-white/20 hover:bg-white/20'
              }`}
              title={isPlaying ? "Stop" : "Play"}
            >
              {isPlaying ? <Square className="w-3.5 h-3.5" /> : <Play className="w-4 h-4" />}
            </button>

            <button 
              onClick={handleReset}
              className="w-7 h-7 flex items-center justify-center hover:bg-white/5 rounded-full transition-colors text-white/20 hover:text-white"
              title="Reset Optical Synth"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>

            <div className="flex items-center bg-white/5 rounded-full border border-white/10 p-0.5">
              <button
                onClick={() => isRecording ? stopRecording() : startRecording()}
                className={`w-7 h-7 flex items-center justify-center rounded-full transition-all ${
                  isRecording
                    ? 'bg-red-500 text-white shadow-lg animate-pulse'
                    : 'hover:bg-white/5 text-white/20 hover:text-red-500'
                }`}
                title={isRecording ? "Stop Recording" : "Start Recording"}
              >
                <Circle className={`w-3.5 h-3.5 ${isRecording ? 'fill-current' : ''}`} />
              </button>
              {isRecording && (
                <RecordingClock seconds={recordingElapsed} format={formatRecordingTime} />
              )}
              <div className="w-px h-3 bg-white/10 mx-0.5" />
              <button aria-expanded={showRecordingSettings}
                onClick={() => { if (!showRecordingSettings) trackPanelOpen('recording'); setShowRecordingSettings(!showRecordingSettings); }}
                className={`w-7 h-7 flex items-center justify-center rounded-full transition-all ${
                  showRecordingSettings
                    ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/20'
                    : 'hover:bg-white/5 text-white/20 hover:text-white'
                }`}
                title="Recording Settings"
              >
                <Settings2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="w-px h-5 bg-white/10" />

          <div className="flex items-center gap-2 px-2">
            <button aria-label="Mute" aria-pressed={isMuted || volume === 0} 
              onClick={() => setIsMuted(!isMuted)} 
              className="text-white/40 hover:text-white transition-colors flex items-center justify-center h-7 w-7"
            >
              {isMuted || volume === 0 ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>
            <div className="flex items-center h-7">
              <input aria-label="Master volume" 
                type="range" 
                min="0" 
                max="1" 
                step="0.01" 
                value={volume} 
                onChange={(e) => setVolume(parseFloat(e.target.value))}
                className="w-14 sm:w-16 h-1 bg-white/10 rounded-lg appearance-none cursor-pointer accent-emerald-500"
              />
            </div>
          </div>

          <div className="w-px h-5 bg-white/10" />

          <div className="hidden xl:flex items-center px-1.5">
            <div className="w-20 h-5 relative bg-white/5 rounded-md overflow-hidden border border-white/10">
              <canvas ref={visualizerCanvasRef} id="visualizer" width="80" height="20" className="w-full h-full opacity-50" />
            </div>
          </div>

          <div className="w-px h-5 bg-white/10" />

          <div className="phase flex flex-col items-end px-2 min-w-[44px] justify-center h-7">
            <span className="text-[10px] font-mono text-white/20 uppercase tracking-widest font-bold leading-none mb-0.5">Phase</span>
            <span ref={phaseRef} className="text-[10px] font-mono font-medium tabular-nums text-white leading-none">
              {Math.floor(scanTime)}
            </span>
          </div>
        </div>

        {/* Streamlined Module Toggles */}
        <div data-keep-clear className="tabs flex items-center gap-1 bg-white/5 p-1 rounded-xl border border-white/10">
          {/* First, so a phone shows it without scrolling the bar */}
          <button aria-expanded={browsing !== null} title="Browse presets"
            onClick={() => { if (browsing === null) { trackPanelOpen('presets'); browse(lastTabRef.current); } else setBrowsing(null); }}
            className={`tab flex items-center gap-1.5 px-2.5 py-2 rounded-lg transition-colors ${browsing !== null ? 'bg-emerald-500 text-white' : 'text-white/40 hover:bg-white/10'}`}
          >
            <LibraryBig className="tab-icon w-3 h-3 opacity-70 hidden lg:block" />
            <span className="text-[10px] font-black uppercase tracking-widest">Presets</span>
          </button>
          {/* Synth Matrix */}
          <div data-on={isSynthMatrixEnabled || undefined} className={`tab flex items-center rounded-lg transition-all duration-300 overflow-hidden ${
            showSettings 
              ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/20' 
              : 'bg-transparent text-white/40'
          }`}>
            <button aria-pressed={isSynthMatrixEnabled} 
              onClick={async () => {
                const nextState = !isSynthMatrixEnabled;
                setIsSynthMatrixEnabled(nextState);
                if (nextState && !isPlaying) {
                  await initAudio();
                  setIsPlaying(true);
                }
              }}
              className={`tab-power px-2 py-2 hover:bg-white/10 transition-colors border-r ${showSettings ? 'border-white/10' : 'border-white/5'}`}
              title="Toggle Optical Synth"
            >
              <div className={`w-1.5 h-1.5 rounded-full transition-all duration-500 ${isSynthMatrixEnabled ? 'bg-white animate-pulse' : 'bg-white/20'}`} />
            </button>
            <button aria-expanded={showSettings} 
              onClick={() => { if (!showSettings) { makeRoom(); trackPanelOpen('settings'); } setShowSettings(!showSettings); }}
              className="px-2.5 py-2 flex items-center gap-1.5 hover:bg-white/10 transition-colors"
              title="Optical Settings"
            >
              <Settings2 className="w-3 h-3 opacity-70" />
              <span className="text-[10px] font-black uppercase tracking-widest">Optical</span>
            </button>
          </div>

          {/* Drone Unit */}
          <div data-on={isDroneEnabled || undefined} className={`tab flex items-center rounded-lg transition-all duration-300 overflow-hidden ${
            showDroneModule 
              ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/20' 
              : 'bg-transparent text-white/40'
          }`}>
            <button aria-pressed={isDroneEnabled} 
              onClick={async () => {
                const nextState = !isDroneEnabled;
                setIsDroneEnabled(nextState);
                // When disabling drone, also stop the sequencer
                if (!nextState) setIsDroneSequencerEnabled(false);
                if (nextState && !isPlaying) {
                  await initAudio();
                  setIsPlaying(true);
                }
              }}
              className={`tab-power px-2 py-2 hover:bg-white/10 transition-colors border-r ${showDroneModule ? 'border-white/10' : 'border-white/5'}`}
              title="Toggle Drone"
            >
              <div className={`w-1.5 h-1.5 rounded-full transition-all duration-500 ${isDroneEnabled ? 'bg-white animate-pulse' : 'bg-white/20'}`} />
            </button>
            <button aria-expanded={showDroneModule} 
              onClick={() => { if (!showDroneModule) { makeRoom(); trackPanelOpen('drone'); } setShowDroneModule(!showDroneModule); }}
              className="px-2.5 py-2 flex items-center gap-1.5 hover:bg-white/10 transition-colors"
              title="Drone Settings"
            >
              <Layers className="w-3 h-3 opacity-70" />
              <span className="text-[10px] font-black uppercase tracking-widest">Drone</span>
            </button>
          </div>

          {/* Drone Seq */}
          <div data-on={isDroneSequencerEnabled || undefined} className={`tab flex items-center rounded-lg transition-all duration-300 overflow-hidden ${
            showSequencerModule 
              ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/20' 
              : 'bg-transparent text-white/40'
          }`}>
            <button aria-pressed={isDroneSequencerEnabled} 
              onClick={async () => {
                const nextState = !isDroneSequencerEnabled;
                setIsDroneSequencerEnabled(nextState);
                if (nextState && !isPlaying) {
                  await initAudio();
                  setIsPlaying(true);
                }
              }}
              className={`tab-power px-2 py-2 hover:bg-white/10 transition-colors border-r ${showSequencerModule ? 'border-white/10' : 'border-white/5'}`}
              title="Toggle Sequencer"
            >
              <div className={`w-1.5 h-1.5 rounded-full transition-all duration-500 ${isDroneSequencerEnabled ? 'bg-white animate-pulse' : 'bg-white/20'}`} />
            </button>
            <button aria-expanded={showSequencerModule} 
              onClick={() => { if (!showSequencerModule) { makeRoom(); trackPanelOpen('sequencer'); } setShowSequencerModule(!showSequencerModule); }}
              className="px-2.5 py-2 flex items-center gap-1.5 hover:bg-white/10 transition-colors"
              title="Sequencer Settings"
            >
              <Zap className="w-3 h-3 opacity-70" />
              <span className="text-[10px] font-black uppercase tracking-widest">Seq</span>
            </button>
          </div>

          {/* Visuals Settings */}
          <div className={`tab flex items-center rounded-lg transition-all duration-300 overflow-hidden ${
            showVisualsModule
              ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/20'
              : 'bg-transparent text-white/40'
          }`}>
            <button
              onClick={() => setIsVisualsEnabled(!isVisualsEnabled)}
              className={`tab-power px-2 py-2 hover:bg-white/10 transition-colors border-r ${showVisualsModule ? 'border-white/10' : 'border-white/5'}`}
              title={isVisualsEnabled ? 'Hide Scan Overlay' : 'Show Scan Overlay'}
            >
              <Eye className={`w-3 h-3 transition-all duration-300 ${isVisualsEnabled ? 'opacity-100' : 'opacity-30'}`} />
            </button>
            <button aria-expanded={showVisualsModule}
              onClick={() => { if (!showVisualsModule) { makeRoom(); trackPanelOpen('visuals'); } setShowVisualsModule(!showVisualsModule); }}
              className="px-2.5 py-2 flex items-center gap-1.5 hover:bg-white/10 transition-colors"
              title="Visual Settings"
            >
              <Sparkles className="w-3 h-3 opacity-70" />
              <span className="text-[10px] font-black uppercase tracking-widest">Visuals</span>
            </button>
          </div>

          <div className="w-px h-5 bg-white/10 mx-0.5" />

          {/* Performance Mode */}
          <motion.button 
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => {
              setIsPerfLayoutChosen(true);
              setShowSettings(true);
              setShowDroneModule(true);
              setShowSequencerModule(true);
              setShowVisualsModule(true);
              setShowMixer(true);
            }}
            className="hidden min-[1366px]:flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all duration-300 bg-white/5 text-white/40 hover:bg-white/10"
          >
            <Activity className="w-3 h-3" />
            <span className="text-[10px] font-black uppercase tracking-widest">Perf</span>
          </motion.button>

          {isPerformanceMode && (
            <motion.button
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={closeAllPanels}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 text-white/40 hover:bg-white/10 hover:text-white transition-all duration-300"
              title="Close All Panels"
            >
              <XCircle className="w-3 h-3" />
              <span className="text-[10px] font-black uppercase tracking-widest">Close All</span>
            </motion.button>
          )}

          {/* Mixer */}
          <motion.button aria-expanded={showMixer} 
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => { if (!showMixer) { makeRoom(); trackPanelOpen('mixer'); } setShowMixer(!showMixer); }}
            className={`tab flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all duration-300 ${
              showMixer 
                ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/20' 
                : 'bg-white/10 text-white/40 hover:bg-white/20'
            }`}
          >
            <Sliders className="w-3 h-3" />
            <span className="text-[10px] font-black uppercase tracking-widest">Mixer</span>
          </motion.button>
        </div>
      </div>
    </header>
  );
}
