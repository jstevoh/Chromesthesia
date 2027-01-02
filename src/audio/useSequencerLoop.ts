// Drives the drone poly sequencer loop on the audio clock with a lookahead scheduler and UI step queue.
import type React from 'react';
import { useEffect } from 'react';
import { type ScannerClock } from '../audio/scannerClock';
import { mutateStep, type Sequencer, type StepSettings } from '../audio/sequencer';
import { isBouncing } from '../bounce/offlineClock';
import { type SCALES } from '../lib/perceptual';
import { StepScheduler, startTicker, swungStepDuration } from '../lib/stepScheduler';
import { type LiveValue } from '../live/liveValue';
import { type SeqVoice } from '../presets';

type Props = {
  isPlaying: boolean;
  isDroneSequencerEnabled: boolean;
  sequencerRef: React.RefObject<Sequencer | null>;
  audioContextRef: React.RefObject<AudioContext | null>;
  droneSequencerSchedulerRef: React.RefObject<StepScheduler | null>;
  effectiveBpm: number;
  droneSequencerSwing: number;
  droneSequencerLastStepRef: React.RefObject<number>;
  isSequencerGenerative: boolean;
  setDroneSequencerVoices: React.Dispatch<React.SetStateAction<SeqVoice[]>>;
  sequencerMutationRate: number;
  droneSequencerVoicesRefState: React.RefObject<SeqVoice[]>;
  stepSettings: () => StepSettings;
  droneSequencerSyncToGlobal: boolean;
  scannerClock: ScannerClock;
  currentDroneStep: LiveValue<number>;
  droneSequencerBpm: number;
  droneSequencerLinkToMatrix: boolean;
  scaleName: keyof typeof SCALES;
  rootNoteIndex: number;
  adjustedScale: number[];
  bpm: number;
};

export function useSequencerLoop({
  isPlaying,
  isDroneSequencerEnabled,
  sequencerRef,
  audioContextRef,
  droneSequencerSchedulerRef,
  effectiveBpm,
  droneSequencerSwing,
  droneSequencerLastStepRef,
  isSequencerGenerative,
  setDroneSequencerVoices,
  sequencerMutationRate,
  droneSequencerVoicesRefState,
  stepSettings,
  droneSequencerSyncToGlobal,
  scannerClock,
  currentDroneStep,
  droneSequencerBpm,
  droneSequencerLinkToMatrix,
  scaleName,
  rootNoteIndex,
  adjustedScale,
  bpm,
}: Props) {
  // Drone Sequencer Loop
  useEffect(() => {
    if (!isPlaying || !isDroneSequencerEnabled || !sequencerRef.current) {
      if (audioContextRef.current) sequencerRef.current?.stop(audioContextRef.current.currentTime);
      droneSequencerSchedulerRef.current?.stop();
      return;
    }

    // Steps run on the audio clock with a lookahead (src/lib/stepScheduler.ts, PLAN
    // item 7): a Worker timer schedules each step about 100 ms ahead at its grid time,
    // and the step grid's highlight follows from a queue in the animation frame.
    const stepLength = (step: number) => swungStepDuration(effectiveBpm, droneSequencerSwing, step);
    const uiQueue: { step: number; time: number }[] = [];

    const playSeqStep = (nextStep: number, audioNow: number) => {
      droneSequencerLastStepRef.current = nextStep;
      uiQueue.push({ step: nextStep, time: audioNow });
      if (isSequencerGenerative) setDroneSequencerVoices(prev => mutateStep(prev, nextStep, sequencerMutationRate));
      sequencerRef.current?.playStep(droneSequencerVoicesRefState.current, nextStep, audioNow, stepSettings());
    };

    // One scheduler for the sequencer's life, so a change of tempo, swing or scale
    // carries on from the step already scheduled instead of restarting the grid.
    let sched = droneSequencerSchedulerRef.current;
    if (!sched) sched = droneSequencerSchedulerRef.current = new StepScheduler({ stepDuration: stepLength, onStep: playSeqStep });
    sched.opts.stepDuration = stepLength;
    sched.opts.onStep = playSeqStep;
    const poll = () => {
      // Read the context each time: a Reset makes a new one with its own clock.
      const c = audioContextRef.current;
      if (!c) return;
      if (!sched!.running || sched!.clock !== c) {
        sched!.clock = c;
        // Synced, it joins the scanner's steps if they are already running.
        const join = droneSequencerSyncToGlobal ? scannerClock.nextOn(c) : null;
        sched!.start(c.currentTime, (droneSequencerLastStepRef.current + 1) % 16, join === null ? undefined : Math.max(0, join - c.currentTime));
      }
      try { sched!.poll(c.currentTime); } catch (err) { console.warn('Sequencer step', err); }
    };
    poll();
    const stopTicker = startTicker(poll);

    let animationFrameId: number;
    const draw = () => {
      let shown = -1;
      const now = audioContextRef.current?.currentTime ?? 0;
      while (uiQueue.length && uiQueue[0].time <= now) shown = uiQueue.shift()!.step;
      if (shown >= 0 && !isBouncing()) currentDroneStep.set(shown);
      animationFrameId = requestAnimationFrame(draw);
    };
    animationFrameId = requestAnimationFrame(draw);
    return () => { stopTicker(); cancelAnimationFrame(animationFrameId); };
  }, [isPlaying, isDroneSequencerEnabled, droneSequencerBpm, droneSequencerLinkToMatrix, scaleName, rootNoteIndex, adjustedScale, droneSequencerSwing, isSequencerGenerative, sequencerMutationRate, droneSequencerSyncToGlobal, bpm]);
}
