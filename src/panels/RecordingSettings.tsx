// The recording settings popover opened from the top bar.
import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Info, Layers, Music, Video, X } from 'lucide-react';
import { PanelKeys } from '../a11y/PanelKeys';
import type { RecordingFormat } from '../audio/recordingFormats';
import { BouncePanel } from '../bounce/BouncePanel';
import type { useBounce } from '../bounce/useBounce';
import RecordingFormatPicker from '../components/RecordingFormatPicker';

type Props = {
  showRecordingSettings: boolean;
  setShowRecordingSettings: React.Dispatch<React.SetStateAction<boolean>>;
  recordingMode: 'audio' | 'video' | 'both';
  setRecordingMode: React.Dispatch<React.SetStateAction<'audio' | 'video' | 'both'>>;
  recordingFormats: RecordingFormat[];
  audioFormat: string;
  setAudioFormat: React.Dispatch<React.SetStateAction<string>>;
  videoFormat: string;
  setVideoFormat: React.Dispatch<React.SetStateAction<string>>;
  recordingProblem: string | null;
  recordingCapture: 'visualization' | 'full';
  setRecordingCapture: React.Dispatch<React.SetStateAction<'visualization' | 'full'>>;
  recordingResolution: '720p' | '1080p' | '1440p' | '4k' | '1080v' | '1440v';
  setRecordingResolution: React.Dispatch<React.SetStateAction<'720p' | '1080p' | '1440p' | '4k' | '1080v' | '1440v'>>;
  recordingFormat: RecordingFormat | undefined;
  recordingQuality: 'studio' | 'high' | 'medium' | 'low';
  setRecordingQuality: React.Dispatch<React.SetStateAction<'studio' | 'high' | 'medium' | 'low'>>;
  bounce: ReturnType<typeof useBounce>;
  mediaType: 'image' | 'video';
  isRecording: boolean;
  startRecording: () => Promise<void>;
};

export function RecordingSettings({
  showRecordingSettings,
  setShowRecordingSettings,
  recordingMode,
  setRecordingMode,
  recordingFormats,
  audioFormat,
  setAudioFormat,
  videoFormat,
  setVideoFormat,
  recordingProblem,
  recordingCapture,
  setRecordingCapture,
  recordingResolution,
  setRecordingResolution,
  recordingFormat,
  recordingQuality,
  setRecordingQuality,
  bounce,
  mediaType,
  isRecording,
  startRecording,
}: Props) {
  return (
    <AnimatePresence>
      {showRecordingSettings && (
        <motion.div role="dialog" aria-label="Recording settings" tabIndex={-1}
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          className="menu-panel menu-popover fixed top-[calc(var(--header-h,72px)+8px)] right-4 left-4 sm:left-auto sm:w-80 max-h-[calc(100dvh-var(--header-h,72px)-24px)] bg-[#0f172a]/95 backdrop-blur-xl rounded-2xl shadow-2xl border border-white/10 z-50 overflow-hidden flex flex-col"
        >
          <PanelKeys onClose={() => setShowRecordingSettings(false)} />
          <div className="p-4 border-b border-white/10 bg-white/5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Video className="w-4 h-4 text-emerald-400" />
              <h2 className="text-xs font-black uppercase tracking-widest text-white">Recording Settings</h2>
            </div>
            <button aria-label="Close recording settings" 
              onClick={() => setShowRecordingSettings(false)}
              className="p-1 hover:bg-white/10 rounded-full transition-colors"
            >
              <X className="w-3.5 h-3.5 text-white/40" />
            </button>
          </div>
          
          <div className="p-4 space-y-4 overflow-y-auto flex-1">
            {/* Mode Selection */}
            <div className="space-y-2">
              <label className="text-[10px] font-bold uppercase tracking-widest text-white/40">Output Mode</label>
              <div className="grid grid-cols-3 gap-1 p-1 bg-white/5 rounded-lg border border-white/10">
                {([
                  { id: 'audio', label: 'Audio', icon: Music },
                  { id: 'video', label: 'Video', icon: Video },
                  { id: 'both', label: 'Both', icon: Layers }
                ] as const).map((mode) => (
                  <button aria-pressed={recordingMode === mode.id}
                    key={mode.id}
                    onClick={() => setRecordingMode(mode.id)}
                    className={`flex flex-col items-center gap-1 py-2 rounded-md transition-all ${
                      recordingMode === mode.id 
                        ? 'bg-emerald-500 text-white shadow-lg' 
                        : 'text-white/40 hover:text-white/60'
                    }`}
                  >
                    <mode.icon className="w-3.5 h-3.5" />
                    <span className="text-[10px] font-bold uppercase">{mode.label}</span>
                  </button>
                ))}
              </div>
              {recordingMode === 'video' && (
                <p className="text-[11px] text-amber-200 leading-relaxed">The picture only, with no sound. Pick Both to record the two together.</p>
              )}
            </div>

            {/* Format Selection */}
            <RecordingFormatPicker
              title={recordingMode === 'audio' ? 'Audio Format' : 'Video Format'}
              formats={recordingFormats}
              value={recordingMode === 'audio' ? audioFormat : videoFormat}
              onChange={recordingMode === 'audio' ? setAudioFormat : setVideoFormat}
            />
            {recordingProblem && (
              <p role="alert" className="text-[11px] text-amber-200 leading-relaxed">{recordingProblem}</p>
            )}

            {/* Capture Mode */}
            {(recordingMode === 'video' || recordingMode === 'both') && (
              <div className="space-y-2">
                <label className="text-[10px] font-bold uppercase tracking-widest text-white/40">Capture</label>
                <div className="grid grid-cols-2 gap-1 p-1 bg-white/5 rounded-lg border border-white/10">
                  {([
                    { id: 'visualization', label: 'Visuals Only' },
                    { id: 'full', label: 'Full Interface' }
                  ] as const).map((mode) => (
                    <button aria-pressed={recordingCapture === mode.id}
                      key={mode.id}
                      onClick={() => setRecordingCapture(mode.id)}
                      className={`flex flex-col items-center gap-1 py-2 rounded-md transition-all ${
                        recordingCapture === mode.id
                          ? 'bg-emerald-500 text-white shadow-lg'
                          : 'text-white/40 hover:text-white/60'
                      }`}
                    >
                      <span className="text-[10px] font-bold uppercase">{mode.label}</span>
                    </button>
                  ))}
                </div>
                {recordingCapture === 'full' && (
                  <p className="text-[10px] text-white/40 italic">Your browser will ask you to select a tab or window to capture.</p>
                )}
              </div>
            )}

            {/* Resolution */}
            {(recordingMode === 'video' || recordingMode === 'both') && (
              <div className="space-y-2">
                <label className="text-[10px] font-bold uppercase tracking-widest text-white/40">Resolution — Landscape</label>
                <div className="grid grid-cols-4 gap-1 p-1 bg-white/5 rounded-lg border border-white/10">
                  {([
                    { id: '720p', label: '720p' },
                    { id: '1080p', label: '1080p' },
                    { id: '1440p', label: '1440p' },
                    { id: '4k', label: '4K' }
                  ] as const).map((res) => (
                    <button aria-pressed={recordingResolution === res.id}
                      key={res.id}
                      onClick={() => setRecordingResolution(res.id)}
                      className={`py-2 rounded-md transition-all text-[10px] font-bold uppercase ${
                        recordingResolution === res.id
                          ? 'bg-emerald-500 text-white shadow-lg'
                          : 'text-white/40 hover:text-white/60'
                      }`}
                    >
                      {res.label}
                    </button>
                  ))}
                </div>
                <label className="text-[10px] font-bold uppercase tracking-widest text-white/40">Resolution — Vertical (9:16)</label>
                <div className="grid grid-cols-2 gap-1 p-1 bg-white/5 rounded-lg border border-white/10">
                  {([
                    { id: '1080v', label: '1080×1920', desc: 'TikTok / Shorts' },
                    { id: '1440v', label: '1440×2560', desc: 'High-Res Vertical' }
                  ] as const).map((res) => (
                    <button aria-pressed={recordingResolution === res.id}
                      key={res.id}
                      onClick={() => setRecordingResolution(res.id)}
                      className={`py-2 rounded-md transition-all ${
                        recordingResolution === res.id
                          ? 'bg-emerald-500 text-white shadow-lg'
                          : 'text-white/40 hover:text-white/60'
                      }`}
                    >
                      <span className="text-[10px] font-bold uppercase block">{res.label}</span>
                      <span className="text-[10px] opacity-60 block">{res.desc}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Quality Selection: a WAV has no bit rate to choose */}
            {recordingFormat?.mimeType !== null && <div className="space-y-2">
              <label className="text-[10px] font-bold uppercase tracking-widest text-white/40">Quality Profile</label>
              <div className="space-y-1">
                {([
                  { id: 'studio', label: 'Studio', audio: '510kbps Audio', video: '15Mbps Video' },
                  { id: 'high', label: 'High (YouTube/TikTok)', audio: '320kbps Audio', video: '8Mbps Video' },
                  { id: 'medium', label: 'Medium / Standard', audio: '192kbps Audio', video: '4Mbps Video' },
                  { id: 'low', label: 'Low / Mobile', audio: '96kbps Audio', video: '1.5Mbps Video' }
                ] as const).map((q) => (
                  <button aria-pressed={recordingQuality === q.id}
                    key={q.id}
                    onClick={() => setRecordingQuality(q.id)}
                    className={`w-full text-left p-2 rounded-lg border transition-all ${
                      recordingQuality === q.id
                        ? 'bg-emerald-500 border-emerald-500 text-white shadow-lg shadow-emerald-500/20'
                        : 'border-transparent hover:bg-white/5 text-white/40'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className={`text-[10px] font-bold uppercase ${recordingQuality === q.id ? 'text-white' : 'text-white/60'}`}>
                        {q.label}
                      </span>
                      {recordingQuality === q.id && <div className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />}
                    </div>
                    <p className="text-[10px] text-white/40 mt-0.5">{{ audio: q.audio, video: q.video, both: `${q.audio} | ${q.video}` }[recordingMode]}</p>
                  </button>
                ))}
              </div>
            </div>}

            <BouncePanel
              state={bounce.state}
              onBounce={bounce.bounce}
              isVideo={mediaType === 'video'}
              isRecording={isRecording}
            />

            {/* Social Platform Tips */}
            <div className="p-3 bg-emerald-500/10 rounded-xl border border-emerald-500/20">
              <div className="flex items-center gap-2 mb-1.5">
                <Info className="w-3 h-3 text-emerald-400" />
                <span className="text-[10px] font-black uppercase tracking-widest text-emerald-400">Compatibility Tip</span>
              </div>
              <p className="text-[10px] text-white/60 leading-relaxed">
                {recordingMode === 'audio' ? (
                  <><b>WAV</b> opens everywhere and suits editing or a DAW. The smaller formats are for sharing.</>
                ) : (
                  <>For <b>QuickTime Player</b>, <b>TikTok</b>, and <b>Instagram</b>, use <b>MP4 (H.264)</b>.
                  YouTube handles <b>WebM</b> perfectly.
                  {!recordingFormats.some(f => f.id === 'mp4') && <><br /><span className="opacity-60 italic">This browser can't make MP4; Chrome, Edge and Safari can.</span></>}</>
                )}
              </p>
            </div>
          </div>
          
          <div className="p-4 bg-black/5 flex gap-2">
            <button 
              onClick={() => {
                setShowRecordingSettings(false);
                startRecording();
              }}
              className="flex-1 bg-emerald-500 text-white py-2 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-emerald-600 transition-colors"
            >
              Start Recording
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
