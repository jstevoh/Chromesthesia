// The overlay over the picture: video loop controls, first-run hints, link note, and status cards.
import React, { type ChangeEvent } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ConsentCard } from '../consent/ConsentCard';
import { TapToPlay, FirstHints } from '../firstRun/FirstRun';
import type { useFirstRun } from '../firstRun/useFirstRun';
import { trackPlaybackStart } from '../lib/analytics';
import { type LiveValue } from '../live/liveValue';
import { Playhead } from '../live/LiveParts';
import { LinkNote } from '../patch/LinkNote';
import type { useLinkedPatch } from '../patch/useLinkedPatch';
import { UpdateCard } from '../pwa/UpdateCard';

type Props = {
  image: string | null;
  videoUrl: string | null;
  isWebcamActive: boolean;
  mediaType: 'image' | 'video';
  isVideoAudioRouted: boolean;
  setIsVideoAudioRouted: React.Dispatch<React.SetStateAction<boolean>>;
  videoRange: [number, number];
  videoDuration: number;
  videoCurrentTime: LiveValue<number>;
  setVideoRange: React.Dispatch<React.SetStateAction<[number, number]>>;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  firstRun: ReturnType<typeof useFirstRun>;
  linked: ReturnType<typeof useLinkedPatch>;
  initAudio: () => Promise<void>;
  isDroneEnabled: boolean;
  isSequencerEnabled: boolean;
  setIsPlaying: React.Dispatch<React.SetStateAction<boolean>>;
  setShowSoundCheck: React.Dispatch<React.SetStateAction<boolean>>;
  handleFeelingLucky: () => Promise<void>;
  handleMediaUpload: (e: ChangeEvent<HTMLInputElement>) => void;
  isPlaying: boolean;
  isRecording: boolean;
};

export function MediaBar({
  image,
  videoUrl,
  isWebcamActive,
  mediaType,
  isVideoAudioRouted,
  setIsVideoAudioRouted,
  videoRange,
  videoDuration,
  videoCurrentTime,
  setVideoRange,
  videoRef,
  firstRun,
  linked,
  initAudio,
  isDroneEnabled,
  isSequencerEnabled,
  setIsPlaying,
  setShowSoundCheck,
  handleFeelingLucky,
  handleMediaUpload,
  isPlaying,
  isRecording,
}: Props) {
  return (
    <main
      className="flex-1 relative flex flex-col items-center justify-center p-4 z-10 overflow-hidden pointer-events-none"
    >
      <AnimatePresence mode="wait">
        {(!image && !videoUrl && !isWebcamActive) ? null : (
          <div className="loop-bar absolute inset-0 px-3 flex flex-col items-center justify-end pb-3 sm:pb-12">
            {/* Video Scrubber */}
            {mediaType === 'video' && videoUrl && (
              <motion.div 
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="pointer-events-auto sm:mb-6 w-full max-w-2xl bg-black/75 p-4 sm:p-6 rounded-3xl border border-white/10"
              >
                <div className="flex flex-col gap-4">
                  <div className="flex justify-between items-center text-[10px] text-white/80 uppercase tracking-widest">
                    <div className="flex items-center gap-4">
                      <span><span className="not-phone">Video </span>Loop<span className="not-phone"> Range</span></span>
                      <button aria-pressed={isVideoAudioRouted} aria-label={`Route Audio to Effects: ${isVideoAudioRouted ? 'ON' : 'OFF'}`}
                        onClick={() => setIsVideoAudioRouted(!isVideoAudioRouted)}
                        className={`px-2 py-0.5 rounded border transition-colors ${isVideoAudioRouted ? 'bg-synth-accent/20 border-synth-accent text-synth-accent' : 'border-white/10 hover:bg-white/5'}`}
                      >
                        <span className="not-phone">Route Audio to </span>Effects: {isVideoAudioRouted ? 'ON' : 'OFF'}
                      </button>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="font-mono whitespace-nowrap">
                        {Math.round((videoRange[0] / 100) * videoDuration * 10) / 10}s - {Math.round((videoRange[1] / 100) * videoDuration * 10) / 10}s
                      </span>
                    </div>
                  </div>
                  
                  <div className="relative h-6 flex items-center">
                    {/* Track */}
                    <div className="absolute inset-0 h-1 bg-white/20 rounded-full my-auto" />
                    
                    {/* Active Range */}
                    <div 
                      className="absolute h-1 bg-white/40 rounded-full my-auto"
                      style={{ 
                        left: `${videoRange[0]}%`, 
                        width: `${videoRange[1] - videoRange[0]}%` 
                      }}
                    />
                    
                    {/* Playhead */}
                    <Playhead time={videoCurrentTime} duration={videoDuration} />

                    {/* Start Handle */}
                    <input aria-label="Loop start, percent of the video" 
                      type="range"
                      min="0"
                      max="100"
                      value={videoRange[0]}
                      onChange={(e) => {
                        const val = Math.min(parseFloat(e.target.value), videoRange[1] - 1);
                        setVideoRange([val, videoRange[1]]);
                        if (videoRef.current) {
                          videoRef.current.currentTime = (val / 100) * videoDuration;
                        }
                      }}
                      className="loop-handle absolute inset-0 my-auto w-full z-20"
                    />
                    
                    {/* End Handle */}
                    <input aria-label="Loop end, percent of the video" 
                      type="range"
                      min="0"
                      max="100"
                      value={videoRange[1]}
                      onChange={(e) => {
                        const val = Math.max(parseFloat(e.target.value), videoRange[0] + 1);
                        setVideoRange([videoRange[0], val]);
                      }}
                      className="loop-handle absolute inset-0 my-auto w-full z-20"
                    />
                  </div>
                </div>
              </motion.div>
            )}

          </div>
        )}
      </AnimatePresence>
      {(firstRun.showStart || linked.waiting) && (
        <TapToPlay
          onPlay={async () => {
            await initAudio();
            trackPlaybackStart({ synthMatrix: true, drone: isDroneEnabled, sequencer: isSequencerEnabled });
            setIsPlaying(true);
          }}
        />
      )}
      {linked.news && <LinkNote news={linked.news} onClose={linked.dismiss} />}
      {firstRun.showHints && (
        <FirstHints
          onClose={() => firstRun.closeHints('closed')}
          onNoSound={() => setShowSoundCheck(true)}
          onLucky={() => { firstRun.closeHints('lucky'); void handleFeelingLucky(); }}
          onPick={() => { void initAudio(); }}
          onFile={(e) => {
            if (!e.target.files?.length) return;
            firstRun.playWhenLoaded();
            handleMediaUpload(e);
            firstRun.closeHints('own_media');
          }}
        />
      )}
      {!firstRun.isFirstRun && !firstRun.showHints && !isPlaying && !isRecording && <UpdateCard />}
      {!firstRun.isFirstRun && !firstRun.showHints && <ConsentCard />}
    </main>
  );
}
