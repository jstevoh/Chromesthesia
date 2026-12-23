// The Poly Sequencer's sound as App.tsx held it before roadmap 1.21, cut out of that file by
// script, for scripts/sequencer-check.mjs. `app` stands for App.tsx's settings. What it called in
// other files (the step envelope, the Rack, the scales) comes from `M`, as the app has it now.
function oldSequencer(ctx, M, app, effects, to) {
  const { RackSection, oscillatorWave, quantizeFrequency, scheduleStepEnvelope, fadeOutStep, BUS_BUDGET } = M;
  const audioContextRef = { current: ctx }, droneSequencerVoicesRef = { current: [] }, droneSequencerLastStepRef = { current: -1 }, uiQueue = [];
  const droneSequencerVoicesRefState = { get current() {
    return app.voices;
  } }, droneSequencerMasterVolumesRef = { get current() {
    return app.volumes;
  } };
  const setDroneSequencerVoices = (next) => {
    app.setVoices(next(app.voices));
  };
  const droneSeqGain = ctx.createGain();
  droneSeqGain.gain.value = app.level;
  const seqTrim = ctx.createGain();
  seqTrim.gain.value = BUS_BUDGET.sequencer;
  droneSeqGain.connect(seqTrim);
  seqTrim.connect(effects.input);
  const seqRackSection = new RackSection(ctx);
  seqRackSection.output(effects.output, to);
  const seqRackRef = { current: seqRackSection };
  const droneSequencerVoices = app.voices;
  const newSequencerVoices = [];
  for (let i = 0; i < 4; i++) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const panner = ctx.createStereoPanner();
    const vType = droneSequencerVoices[i].type;
    osc.type = vType === "auto" ? i === 3 ? "square" : "sine" : oscillatorWave(vType);
    gain.gain.value = 0;
    filter.type = "lowpass";
    filter.frequency.value = 2e3;
    panner.pan.value = i % 2 === 0 ? -0.3 : 0.3;
    osc.connect(filter);
    seqRackSection.voice(i, filter, gain);
    gain.connect(panner);
    panner.connect(droneSeqGain);
    osc.start();
    newSequencerVoices.push({ osc, gain, filter, panner });
  }
  droneSequencerVoicesRef.current = newSequencerVoices;
  return {
    level: (now) => droneSeqGain.gain.setTargetAtTime(app.level, now, 0.05),
    rack: () => seqRackRef.current?.set(app.voices.map((v) => v.type), app.dials),
    stop: (now) => {
      droneSequencerVoicesRef.current.forEach((v) => fadeOutStep(v.gain.gain, now));
      seqRackRef.current?.release();
    },
    step: (nextStep, audioNow) => {
      const { generative: isSequencerGenerative, rate: sequencerMutationRate, link: droneSequencerLinkToMatrix, scale: adjustedScale, bpm: effectiveBpm } = app;
      const baseStepDuration = 60 / (effectiveBpm * 4);
      const playSeqStep = (nextStep2, audioNow2) => {
        droneSequencerLastStepRef.current = nextStep2;
        uiQueue.push({ step: nextStep2, time: audioNow2 });
        if (isSequencerGenerative) {
          setDroneSequencerVoices((prev) => {
            let newVoices = null;
            prev.forEach((voice, i) => {
              if (Math.random() < sequencerMutationRate) {
                if (!newVoices) {
                  newVoices = prev.map((v) => ({
                    ...v,
                    steps: [...v.steps],
                    pitch: [...v.pitch],
                    duration: [...v.duration]
                  }));
                }
                const r = Math.random();
                if (r < 0.4) {
                  newVoices[i].steps[nextStep2] = !newVoices[i].steps[nextStep2];
                } else if (r < 0.7) {
                  const currentPitch = newVoices[i].pitch[nextStep2];
                  const shift = Math.random() > 0.5 ? 2 : -2;
                  newVoices[i].pitch[nextStep2] = Math.max(24, Math.min(108, currentPitch + shift));
                } else {
                  newVoices[i].duration[nextStep2] = Math.random() * 0.9 + 0.1;
                }
              }
            });
            return newVoices || prev;
          });
        }
        droneSequencerVoicesRef.current.forEach((voice, i) => {
          const vSettings = droneSequencerVoicesRefState.current[i];
          const prob = vSettings.probability[nextStep2] ?? 1;
          const shouldTrigger = vSettings.steps[nextStep2] && Math.random() < prob;
          if (shouldTrigger) {
            let midiNote = vSettings.pitch[nextStep2];
            if (droneSequencerLinkToMatrix) {
              const freq2 = 440 * Math.pow(2, (midiNote - 69) / 12);
              const quantizedFreq = quantizeFrequency(freq2, adjustedScale);
              midiNote = 69 + 12 * Math.log2(quantizedFreq / 440);
            }
            const freq = 440 * Math.pow(2, (midiNote - 69) / 12);
            const stepVol = vSettings.volume[nextStep2] * droneSequencerMasterVolumesRef.current[i];
            const adsr = vSettings.adsr;
            const duration = vSettings.duration[nextStep2] ?? 0.5;
            const noteDuration = baseStepDuration * duration;
            try {
              voice.osc.type = vSettings.type === "auto" ? i === 3 ? "square" : "sine" : oscillatorWave(vSettings.type);
              voice.osc.frequency.setValueAtTime(freq, audioNow2);
              scheduleStepEnvelope(voice.gain.gain, audioNow2, stepVol, noteDuration, adsr);
              seqRackRef.current?.step(i, audioNow2, freq, vSettings.volume[nextStep2], noteDuration);
            } catch (err) {
              console.warn("Sequencer voice", i, "step", nextStep2, err);
            }
          }
        });
      };
      playSeqStep(nextStep, audioNow);
    },
    preview: (vIdx, sIdx) => {
      const { voices: droneSequencerVoices2, link: droneSequencerLinkToMatrix, scale: adjustedScale, bpm: effectiveBpm } = app;
      const playStep = (vIdx2, sIdx2) => {
        if (!audioContextRef.current || !droneSequencerVoicesRef.current[vIdx2]) return;
        const audioNow = audioContextRef.current.currentTime;
        const voice = droneSequencerVoicesRef.current[vIdx2];
        const vSettings = droneSequencerVoices2[vIdx2];
        let midiNote = vSettings.pitch[sIdx2];
        if (droneSequencerLinkToMatrix) {
          const freq2 = 440 * Math.pow(2, (midiNote - 69) / 12);
          const quantizedFreq = quantizeFrequency(freq2, adjustedScale);
          midiNote = 69 + 12 * Math.log2(quantizedFreq / 440);
        }
        const freq = 440 * Math.pow(2, (midiNote - 69) / 12);
        const stepVol = vSettings.volume[sIdx2] * droneSequencerMasterVolumesRef.current[vIdx2];
        const adsr = vSettings.adsr;
        const duration = vSettings.duration[sIdx2] ?? 0.5;
        const baseStepDuration = 60 / (effectiveBpm * 4);
        const noteDuration = baseStepDuration * duration;
        voice.osc.type = vSettings.type === "auto" ? vIdx2 === 3 ? "square" : "sine" : oscillatorWave(vSettings.type);
        voice.osc.frequency.setValueAtTime(freq, audioNow);
        scheduleStepEnvelope(voice.gain.gain, audioNow, stepVol, noteDuration, adsr);
        seqRackRef.current?.step(vIdx2, audioNow, freq, vSettings.volume[sIdx2], noteDuration);
      };
      playStep(vIdx, sIdx);
    }
  };
}
export {
  oldSequencer
};
