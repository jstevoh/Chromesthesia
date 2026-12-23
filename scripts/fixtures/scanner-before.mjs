// The scanner's sound as App.tsx held it before roadmap 1.22, cut out of that file by script,
// for scripts/scanner-voices-check.mjs. `app` stands for App.tsx's settings. What it called in
// other files (the pitches, the gates, the Rack) comes from `M`, as the app has it now.
function oldScanner(ctx, M, app, to, onNote) {
  const { WAVE_TABLES, toneWaves, voiceCountGain, Rack, GateEnvelope, ENVELOPE_LEAD, rackVoiceOf, pathPlace, rgbToHsl, readColour, pitchOf, wheelPitchClass, namedHue, quantizeFrequency, loudnessWeight, envelopeTimes, unisonCents, glideTo, startAt, setVoiceLevel, RACK_VOICE_LEVEL, filterOctaves, toneName, errorOnce, fixedLevelLift, ChangeGate } = M;
  const SAMPLE_POINTS = 16;
  const periodicWavesRef = { current: {} }, scannerLevelGainRef = { current: null }, scannerLevelRef = { current: 0 }, rackRef = { current: null };
  const rackSettingsRef = { current: app.rack }, oscillatorsRef = { current: [] }, audioContextRef = { current: ctx };
  const voiceStatesRef = { current: new Array(16).fill(false) }, voiceWaveStateRef = { current: new Array(16).fill("") };
  const hueStateRef = { current: new Array(16).fill(null) }, pitchOffsetRef = { current: new Array(16).fill(null) };
  const changeGateRef = { current: new ChangeGate() }, scannedCountRef = { current: 16 }, scanPointsRef = { current: [] };
  const mutationOffsetsRef = { current: new Array(16).fill({ x: 0, y: 0 }) };
  const isEvolving = false, mutationAmount = 0, mouseInfluence = 0, scanScale = 1, scanCenterX = 0.5, scanCenterY = 0.5, scanPointSize = 1;
  const mousePos = null, mouseRadius = 1, mouseRadiusSq = 1, vizScaleX = 1, vizScaleY = 1;
  const midi = { voice: (_, ...note) => onNote(...note) };
  const synthMatrixGain = ctx.createGain();
  synthMatrixGain.connect(to);
  Object.entries(WAVE_TABLES).forEach(([name, data]) => {
    periodicWavesRef.current[name] = ctx.createPeriodicWave(
      new Float32Array(data.real),
      new Float32Array(data.imag)
    );
  });
  Object.assign(periodicWavesRef.current, toneWaves(ctx));
  const scannerLevelGain = ctx.createGain();
  scannerLevelGain.gain.value = voiceCountGain(1, true);
  const rack = new Rack(ctx, synthMatrixGain);
  rack.set(rackSettingsRef.current);
  rackRef.current = rack;
  scannerLevelGain.connect(rack.oscillators);
  scannerLevelGainRef.current = scannerLevelGain;
  const newOscillators = [];
  for (let i = 0; i < SAMPLE_POINTS; i++) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const envGain = ctx.createGain();
    const envelope = new GateEnvelope(envGain.gain);
    const filter = ctx.createBiquadFilter();
    const panner = ctx.createStereoPanner();
    osc.type = "sine";
    gain.gain.value = 0;
    filter.type = "lowpass";
    panner.pan.value = 0;
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(envGain);
    envGain.connect(panner);
    panner.connect(scannerLevelGain);
    osc.start();
    newOscillators.push({ osc, gain, envelope, filter, panner, heard: false });
  }
  oscillatorsRef.current = newOscillators;
  const scan = (step, whenHeard, imageData, currentW, currentH, rawX, rawY) => {
    const { isMuted, baseFreq, freqRange, freqMod, ampMod, cutoffMod, qMod, voiceMappings, voiceWaveShapes, triggerThreshold, adsr, isSequencerEnabled, adjustedScale, quantizeAmount, voiceCount, voicesOn, playOnChange, changeAmount, isPerformanceMode, pitchMode, hueWheel, colourMode, isScaleLocked, glide, pitchModSemis, rootNoteIndex, loudnessContour, autoLevel } = app;
    const newPoints = [];
    const clockNow = audioContextRef.current.currentTime;
    const envAt = Math.max(step ? step.time : 0, clockNow + ENVELOPE_LEAD);
    const audioNow = step ? envAt : clockNow;
    const evolveKeep = step ? Math.pow(0.95, step.seconds * 60) : 0.95;
    const rackVoices = rackRef.current?.playing ? rackRef.current : null;
    const voiceStep = isPerformanceMode && !rackVoices && voiceCount === 16 ? 2 : 1;
    const changes = changeGateRef.current;
    if (!playOnChange) changes.forget();
    if (scannedCountRef.current !== voiceCount) {
      scannedCountRef.current = voiceCount;
      pitchOffsetRef.current.fill(null);
      hueStateRef.current.fill(null);
      changes.forget();
    }
    let weightSum = 0, weightCount = 0;
    const setLevels = [];
    for (let i = 0; i < SAMPLE_POINTS; i++) {
      try {
        const voice = oscillatorsRef.current[i], { osc, gain, envelope, filter, panner } = voice;
        const skipped = i % voiceStep !== 0;
        if (skipped && !voiceStatesRef.current[i]) continue;
        const rackVoice = rackVoiceOf(i, voiceCount);
        let x = rawX[pathPlace(Math.min(i, voiceCount - 1), voiceCount)];
        let y = rawY[pathPlace(Math.min(i, voiceCount - 1), voiceCount)];
        if (isEvolving) {
          x += mutationOffsetsRef.current[i].x * currentW * mutationAmount;
          y += mutationOffsetsRef.current[i].y * currentH * mutationAmount;
        }
        x = (x - currentW / 2) * scanScale + currentW * scanCenterX;
        y = (y - currentH / 2) * scanScale + currentH * scanCenterY;
        if (mousePos) {
          const dx = mousePos.x * currentW - x;
          const dy = mousePos.y * currentH - y;
          const distSq = dx * dx + dy * dy;
          if (distSq < mouseRadiusSq) {
            const force = (1 - Math.sqrt(distSq) / mouseRadius) * mouseInfluence;
            x += dx * force;
            y += dy * force;
          }
        }
        x = Math.max(0, Math.min(currentW - 1, x));
        y = Math.max(0, Math.min(currentH - 1, y));
        if (i < voiceCount && !skipped) newPoints.push({ x: x * vizScaleX, y: y * vizScaleY });
        if (!voicesOn[i] || skipped) {
          changes.forget(i);
          envelope.fade(envAt, 0.05);
          rackVoices?.off(rackVoice, audioNow);
          voiceStatesRef.current[i] = false;
          midi.voice(audioContextRef.current, audioNow, i, false);
          continue;
        }
        const sampleX = Math.floor(x);
        const sampleY = Math.floor(y);
        if (sampleX >= 0 && sampleX < currentW && sampleY >= 0 && sampleY < currentH) {
          let r, g, b;
          if (scanPointSize <= 1) {
            const index = (sampleY * currentW + sampleX) * 4;
            r = imageData[index];
            g = imageData[index + 1];
            b = imageData[index + 2];
          } else {
            const radius = Math.floor(scanPointSize / 2);
            const x0 = Math.max(0, sampleX - radius);
            const x1 = Math.min(currentW - 1, sampleX + radius);
            const y0 = Math.max(0, sampleY - radius);
            const y1 = Math.min(currentH - 1, sampleY + radius);
            const span = Math.max(x1 - x0, y1 - y0, 1);
            const stride = span > 5 ? Math.ceil(span / 5) : 1;
            let totalR = 0, totalG = 0, totalB = 0, count = 0;
            for (let py = y0; py <= y1; py += stride) {
              const rowBase = py * currentW;
              for (let px = x0; px <= x1; px += stride) {
                const idx = (rowBase + px) * 4;
                totalR += imageData[idx];
                totalG += imageData[idx + 1];
                totalB += imageData[idx + 2];
                count++;
              }
            }
            r = totalR / count;
            g = totalG / count;
            b = totalB / count;
          }
          const hsl = rgbToHsl(r, g, b);
          const colour = readColour(r, g, b, colourMode, hueStateRef.current[i]);
          if (colour.hasHue) hueStateRef.current[i] = colour.hue;
          const traits = {
            brightness: colour.brightness,
            hue: colour.hue,
            saturation: colour.saturation,
            lightness: colour.lightness,
            x: x / currentW,
            y: y / currentH,
            height: 1 - y / currentH
          };
          const voiceMapping = voiceMappings[i];
          const voiceAdsr = adsr[i];
          const freqTrait = traits[voiceMapping.frequency];
          const pitch = pitchOf(voiceCount, {
            mode: pitchMode,
            i,
            baseFreq,
            freqRange,
            freqMod,
            pitchModSemis,
            trait: freqTrait,
            traitIsHue: voiceMapping.frequency === "hue",
            hasHue: colour.hasHue,
            rootPc: rootNoteIndex,
            prevOffset: pitchOffsetRef.current[i],
            huePc: hueWheel === "even" ? void 0 : wheelPitchClass(hueWheel, namedHue(colour.hue, colourMode))
          });
          pitchOffsetRef.current[i] = pitch.offset;
          let freq = pitch.freq;
          if (isScaleLocked || isSequencerEnabled) {
            const quantizedFreq = quantizeFrequency(freq, adjustedScale);
            freq = freq + (quantizedFreq - freq) * quantizeAmount;
          }
          const ampTrait = traits[voiceMapping.amplitude];
          const rawWeight = loudnessWeight(freq, loudnessContour);
          weightSum += rawWeight * rawWeight;
          weightCount++;
          const onThreshold = triggerThreshold;
          const offThreshold = Math.max(0.02, triggerThreshold * 0.6);
          const isBright = voiceStatesRef.current[i] ? ampTrait > offThreshold : ampTrait > onThreshold;
          const times = envelopeTimes(voiceAdsr, {
            attack: traits[voiceMapping.attack],
            decay: traits[voiceMapping.decay],
            sustain: traits[voiceMapping.sustain],
            release: traits[voiceMapping.release]
          });
          const strikes = playOnChange && isBright && changes.strikes(i, envAt, r, g, b, changeAmount);
          if (strikes) changes.strike(i, envAt, r, g, b, freq, times.attack + times.decay);
          if (playOnChange) freq = changes.pitch(i) ?? freq;
          const isTriggered = isBright && (!playOnChange || changes.holds(i, envAt));
          const cents = pitchMode === "picture" ? unisonCents(i, voiceCount) : 0;
          const move = voice.heard ? glideTo : startAt;
          voice.heard = true;
          move(osc.frequency, freq * Math.pow(2, cents / 1200), audioNow, Math.max(5e-3, glide));
          if (isTriggered) {
            const opening = strikes || !voiceStatesRef.current[i];
            const level = ampTrait * rawWeight * ampMod * (isMuted ? 0 : 1), envelopeNow = envelope.levelAt(envAt);
            setLevels.push((norm) => setVoiceLevel(gain.gain, envAt, level / norm, opening, envelopeNow));
            if (opening) envelope.open(envAt, times);
            else envelope.track(envAt, times.sustain);
          } else if (voiceStatesRef.current[i]) {
            envelope.close(envAt, times.release);
          }
          voiceStatesRef.current[i] = isTriggered;
          const struck = rackVoices?.voice(rackVoice, audioNow, {
            hz: freq,
            level: Math.min(1, ampTrait * rawWeight * ampMod * RACK_VOICE_LEVEL) * (isMuted ? 0 : 1),
            bright: Math.max(0, Math.min(1, traits[voiceMapping.cutoff] + filterOctaves(i, voiceCount) / 5)),
            pan: traits[voiceMapping.pan] * 2 - 1,
            open: isTriggered,
            strike: playOnChange ? strikes : void 0
          });
          midi.voice(audioContextRef.current, struck?.at ?? envAt, i, isTriggered, struck?.hz ?? freq, ampTrait, rackVoices ? !!struck?.strike : playOnChange ? strikes : void 0);
          if (isTriggered) newPoints[newPoints.length - 1].freq = freq;
          const cutoffTrait = traits[voiceMapping.cutoff];
          move(filter.frequency, (800 + cutoffTrait * cutoffMod) * Math.pow(2, filterOctaves(i, voiceCount)), audioNow, 0.05);
          const qTrait = traits[voiceMapping.q];
          move(filter.Q, Math.min(12, qTrait * qMod), audioNow, 0.05);
          const panTrait = traits[voiceMapping.pan];
          const targetPan = panTrait * 2 - 1;
          move(panner.pan, targetPan, audioNow, 0.05);
          if (isEvolving && isTriggered) {
            mutationOffsetsRef.current[i] = {
              x: mutationOffsetsRef.current[i].x * evolveKeep + (traits.hue - 0.5) * 2 * (1 - evolveKeep),
              y: mutationOffsetsRef.current[i].y * evolveKeep + (traits.brightness - 0.5) * 2 * (1 - evolveKeep)
            };
          }
          whenHeard(() => {
            const chosen = voiceWaveShapes[i];
            const wave = chosen !== "auto" ? chosen : voiceCount !== 16 ? toneName(i) : hsl.h >= 0.33 && hsl.h < 0.66 ? "triangle" : "sine";
            if (voiceWaveStateRef.current[i] !== wave) {
              const table = periodicWavesRef.current[wave];
              if (table) osc.setPeriodicWave(table);
              else osc.type = wave;
              voiceWaveStateRef.current[i] = wave;
            }
          });
        }
      } catch (e) {
        errorOnce("Scanning error at point", i, e);
      }
    }
    whenHeard(() => {
      scanPointsRef.current = newPoints;
    });
    rackVoices?.flush();
    if (weightCount) {
      const norm = Math.sqrt(weightSum / weightCount);
      setLevels.forEach((set) => set(norm));
    }
    if (scannerLevelGainRef.current) {
      let sounding = 0;
      for (let i = 0; i < SAMPLE_POINTS; i += voiceStep) if (voiceStatesRef.current[i]) sounding++;
      const level = voiceCountGain(sounding * voiceStep, autoLevel) * (autoLevel ? 1 : fixedLevelLift(voiceCount));
      if (level !== scannerLevelRef.current) {
        scannerLevelGainRef.current.gain.setTargetAtTime(level, audioNow, level < scannerLevelRef.current ? 0.015 : 0.25);
        scannerLevelRef.current = level;
      }
    }
  };
  return {
    scan,
    points: () => scanPointsRef.current,
    rack: () => rackRef.current?.set(app.rack),
    renew: () => {
      hueStateRef.current.fill(null);
      pitchOffsetRef.current.fill(null);
    },
    releaseRack: () => rackRef.current?.release(),
    stop: (now) => {
      voiceStatesRef.current.fill(false);
      oscillatorsRef.current.forEach(({ envelope }) => envelope.fade(now + ENVELOPE_LEAD, 0.1));
    },
    volume: (level, audible, now) => synthMatrixGain.gain.setTargetAtTime(audible ? level : 0, now, 0.05)
  };
}
export {
  oldScanner
};
