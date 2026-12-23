// The effects as App.tsx, effectNodes.ts and effectSettings.ts held them before roadmap 1.19,
// for scripts/effects-check.mjs to compare with. Bundled from that code. To change how an
// effect sounds on purpose, change it here as well.
function filterCutoff(v) {
  return v < 0.5 ? 200 + v * 4e3 : 2200 + (v - 0.5) * 4600;
}
var filterMode = (v) => v < 0.33 ? "lowpass" : v < 0.66 ? "bandpass" : "highpass";
var same = {};
var clamp01 = (v) => Math.max(0, Math.min(1, v));
var swing = (cents, hz) => cents / (1200 / Math.LN2 * 2 * Math.PI * hz);
var DETUNE = { cents: 25, hz: 0.6 };
var WOW = { cents: 30, hz: 0.7 };
var FLUTTER = { cents: 5, hz: 6.3 };
var ECHOES = [0.089, 0.144, 0.233, 0.377, 0.61].map((t, i) => [t, 1 / (i + 1)]).concat([0.113, 0.183, 0.296, 0.48, 0.776].map((t, i) => [t, 1 / (i + 1.5)]));
var power = (levels2) => levels2.reduce((sum, g) => sum + g * g, 0);
var FIVE = power(ECHOES.slice(0, 5).map((e) => e[1]));
function echoLevels(density) {
  const levels2 = ECHOES.map(([, level], i) => level * (i === 0 ? 1 : i < 5 ? clamp01(density * 8 - (i - 1)) : clamp01((density - 0.5) * 10 - (i - 5))));
  const even = Math.sqrt(FIVE / power(levels2));
  return levels2.map((g) => g * even);
}
var TABLE = {
  // Character
  drive: ({ drive, tone = 0.7, mix = 1 }, a) => {
    const d = drive ?? a;
    return [{ gain: 1 + d * 5 }, { curve: ["tanh", 2 + d * 8] }, { frequency: 1e3 + tone * 1e4 }, { gain: 0.7 / (1 + d * 2) }, { gain: 1 - mix }, { gain: mix }];
  },
  sweeten: ({ compression, warmth = 0.3, bass = 0.4 }, a) => {
    const c = compression ?? a;
    return [{ threshold: -10 - c * 20, ratio: 1.5 + c * 3 }, { gain: bass * 8 }, { curve: ["tanh", 1 + warmth * 4] }];
  },
  fuzz: ({ fuzz, tone = 0.6, mix = 0.8 }, a) => {
    const f = fuzz ?? a;
    return [{ gain: 1 + f * 3 }, { curve: ["tanh", 5 + f * 25] }, { frequency: 1e3 + tone * 9e3 }, { gain: 0.5 / (1 + f) }, { gain: 1 - mix }, { gain: mix }];
  },
  howl: ({ drive, frequency = 0.5, resonance = 0.5 }, a) => [{ curve: ["tanh", 3 + (drive ?? a) * 12] }, { frequency: 400 + frequency * 2500, Q: 2 + resonance * 10 }, { gain: 0.4 / (1 + resonance * 0.5) }],
  swell: ({ attack, sustain = 0.7 }, a) => [same, { attack: attack ?? a, sustain }],
  crush: ({ bitDepth, saturation = 0.3, mix = 0.8 }, a) => [{ curve: ["tanh", 1 + saturation * 5] }, { curve: ["steps", Math.floor(3 + (1 - (bitDepth ?? a)) * 8)] }, same, { gain: 1 - mix }, { gain: mix }],
  // Movement
  doubler: ({ delay, mix = 0.5, detune = 0.3 }, a) => [
    { delayTime: 0.01 + (delay ?? a) * 0.04 },
    { gain: 1 - mix },
    { gain: mix },
    { frequency: DETUNE.hz },
    { gain: swing(detune * DETUNE.cents, DETUNE.hz) }
  ],
  vibrato: ({ rate, depth = 0.5 }, a) => [same, { frequency: 1 + (rate ?? a) * 6 }, { gain: 1e-3 + depth * 4e-3 }],
  phaser: ({ rate, depth = 0.5, feedback = 0.4 }, a) => [...Array.from({ length: 8 }, () => ({ Q: 0.5 + depth * 2 })), { frequency: 0.1 + (rate ?? a) * 1.5 }, { gain: 800 + depth * 2e3 }, { gain: feedback * 0.5 }],
  tremolo: ({ rate, depth = 0.5 }, a) => [same, { frequency: 1 + (rate ?? a) * 10 }, { gain: depth * 0.8 }, { offset: 1 - depth * 0.8 }],
  pitch: ({ shift, mix = 0.5 }, a) => {
    const s = shift ?? a;
    return [same, { frequency: 5 + s * 40 }, { gain: 5e-3 + s * 5e-3 }, { gain: 1 - mix }, { gain: mix }];
  },
  vortex: ({ rate, depth = 0.5, feedback = 0.5 }, a) => [same, { gain: 0.3 + feedback * 0.45 }, same, { frequency: 0.08 + (rate ?? a) * 0.4 }, { gain: 1e-3 + depth * 4e-3 }],
  // Diffusion
  cascade: ({ time, feedback = 0.5, tone = 0.6 }, a) => [{ delayTime: 0.2 + (time ?? a) * 0.6 }, { gain: 0.25 + feedback * 0.45 }, { frequency: 5e3 - tone * 2e3 }, { frequency: 80 + tone * 100 }],
  reels: ({ time, feedback = 0.5, wow = 0.4, tone = 0.6 }, a) => [
    { delayTime: 0.15 + (time ?? a) * 0.35 },
    { gain: 0.3 + feedback * 0.4 },
    { frequency: 3500 - tone * 1500 },
    same,
    { curve: ["tanh", 1.5 + tone * 2] },
    { frequency: 0.4 + wow * 1.2 },
    { gain: 1e-3 + wow * 3e-3 },
    { frequency: 4 + wow * 3 },
    { gain: 2e-4 + wow * 3e-4 }
  ],
  echo: ({ time, feedback = 0.5, tone = 0.6, modulation = 0.3 }, a) => [
    { delayTime: 0.15 + (time ?? a) * 0.8 },
    { gain: 0.3 + feedback * 0.45 },
    { frequency: 4e3 - tone * 1500 },
    same,
    { frequency: 0.1 + modulation * 0.4 },
    { gain: 2e-3 + modulation * 4e-3 }
  ],
  space: ({ size, decay = 0.5, brightness = 0.5, mix = 0.5, predelay = 0.3 }, a) => {
    const s = size ?? a;
    return [
      { impulse: ["room", 2 + s * 6, 1.5 - decay * 0.7, 0.4 + (1 - brightness) * 0.3] },
      { delayTime: 0.03 + predelay * 0.05 },
      { frequency: 150 + s * 100 },
      { gain: 1 - mix * 0.4 },
      { gain: 0.3 + mix * 0.5 }
    ];
  },
  collage: ({ density, spread = 0.5, mix = 0.5 }, a) => echoLevels(density ?? a).flatMap((level, i) => [{ delayTime: ECHOES[i][0] * (0.5 + spread * 1.5) }, { gain: 0.25 * mix * level }]),
  reverse: ({ time, mix = 0.5 }, a) => [{ impulse: ["reverse", 0.5 + (time ?? a) * 2] }, { gain: 1 - mix * 0.4 }, { gain: 0.3 + mix * 0.4 }],
  // Texture
  filter: ({ cutoff, resonance = 0.3, mode = 0 }, a) => [{ type: filterMode(mode), frequency: filterCutoff(cutoff ?? a), Q: 1 + resonance * 4 }],
  squash: ({ threshold, ratio = 0.5, attack = 0.3, release = 0.5 }, a) => [{ threshold: -30 - (threshold ?? a) * 20, ratio: 4 + ratio * 12, attack: 1e-3 + attack * 0.01, release: 0.05 + release * 0.15 }, { curve: ["tanh", 1 + a * 4] }],
  cassette: ({ bandwidth, noise = 0.3, wow = 0.3 }, a) => {
    const b = bandwidth ?? a;
    return [
      { frequency: 6e3 - b * 3e3 },
      { frequency: 60 + b * 100 },
      same,
      same,
      { gain: 8e-3 * noise },
      { delayTime: 5e-3 },
      { frequency: WOW.hz },
      { gain: swing(wow * WOW.cents, WOW.hz) },
      { frequency: FLUTTER.hz },
      { gain: swing(wow * FLUTTER.cents, FLUTTER.hz) }
    ];
  },
  broken: ({ bitDepth, mix = 0.8 }, a) => [{ curve: ["steps", Math.floor(3 + (1 - (bitDepth ?? a)) * 12), mix] }, { gain: 1 - mix * 0.2 }],
  interference: ({ frequency, amount = 0.3 }, a) => [same, { gain: 0.03 * amount }, { frequency: 2e3 + (frequency ?? a) * 2e3 }],
  radio: ({ bandwidth, noise = 0.3, crunch = 0.4 }, a) => {
    const b = bandwidth ?? a;
    return [{ frequency: 800 + b * 2e3, Q: 2 + b * 3 }, same, { gain: 0.015 * noise }, { curve: ["steps", Math.floor(4 + (1 - crunch) * 12)] }];
  }
};
var effectValues = (effect, p) => TABLE[effect]?.(p, Object.values(p)[0] ?? 0.5) ?? [];
function stepCurve(n, mix = 1) {
  const curve = new Float32Array(8192);
  for (let i = 0; i < 8192; i++) {
    const x = i * 2 / 8192 - 1;
    curve[i] = (1 - mix) * x + mix * Math.round(x * n) / n;
  }
  return curve;
}
var tanhCurves = /* @__PURE__ */ new Map();
function makeDistortionCurve(amount) {
  const key = amount.toFixed(2);
  let curve = tanhCurves.get(key);
  if (!curve) {
    curve = new Float32Array(8192);
    for (let i = 0; i < 8192; i++) curve[i] = Math.tanh(amount * (i * 2 / 8192 - 1));
    tanhCurves.set(key, curve);
  }
  return curve;
}
var drawCurve = ([kind, n, mix]) => kind === "tanh" ? makeDistortionCurve(n) : stepCurve(n, mix);
function setValues(node, values) {
  for (const [key, value] of Object.entries(values)) {
    if (key === "curve") node.curve = drawCurve(value);
    else if (node[key] instanceof AudioParam) node[key].value = value;
    else node[key] = value;
  }
}
function reverseImpulse(ctx, seconds) {
  const length = Math.floor(ctx.sampleRate * seconds);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(i / length, 1.5) * 0.8;
  }
  return impulse;
}
var ringing = /* @__PURE__ */ new WeakMap();
var levels = /* @__PURE__ */ new WeakMap();
function swapReverb(ctx, from, nodes, to, impulse) {
  const old = nodes[0], reverb = ctx.createConvolver(), level = ctx.createGain();
  reverb.buffer = impulse;
  reverb.connect(level);
  level.connect(to);
  levels.set(reverb, level);
  from.connect(reverb);
  from.disconnect(old);
  nodes[0] = reverb;
  for (const r of ringing.get(nodes) ?? []) {
    r.level.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
    setTimeout(() => {
      r.reverb.disconnect();
      r.level.disconnect();
    }, 800);
  }
  const oldLevel = levels.get(old);
  ringing.set(nodes, oldLevel ? [{ reverb: old, level: oldLevel }] : []);
  setTimeout(() => {
    old.disconnect();
    oldLevel?.disconnect();
  }, ((old.buffer?.duration ?? 0) + 0.2) * 1e3);
}
var pendingImpulse = /* @__PURE__ */ new WeakMap();
var IMPULSE_WAIT = 150;
function moveEffect(ctx, effect, nodes, input, before, after, shapes) {
  const was = effectValues(effect, before);
  effectValues(effect, after).forEach((values, i) => {
    const node = nodes[i];
    if (!node) return;
    for (const [key, value] of Object.entries(values)) {
      if (String(was[i]?.[key]) === String(value)) continue;
      if (key === "curve") {
        node.curve = drawCurve(value);
      } else if (key === "impulse") {
        clearTimeout(pendingImpulse.get(nodes));
        const [kind, ...n] = value;
        pendingImpulse.set(nodes, setTimeout(() => {
          const impulse = kind === "room" ? shapes.room(ctx, n[0], n[1], n[2]) : reverseImpulse(ctx, n[0]);
          swapReverb(ctx, kind === "room" ? nodes[1] : input, nodes, nodes[nodes.length - 1], impulse);
        }, IMPULSE_WAIT));
      } else if (node[key] instanceof AudioParam) {
        node[key].setTargetAtTime(value, ctx.currentTime, 0.1);
      } else {
        node[key] = value;
      }
    }
  });
}
function dropEffect(nodes) {
  clearTimeout(pendingImpulse.get(nodes));
  levels.get(nodes[0])?.disconnect();
  for (const r of ringing.get(nodes) ?? []) {
    r.reverb.disconnect();
    r.level.disconnect();
  }
}

var chain = (...nodes) => nodes.reduce((from, to) => from.connect(to));
function bend(ctx, delay) {
  const lfo = ctx.createOscillator(), depth = ctx.createGain();
  lfo.connect(depth).connect(delay.delayTime);
  lfo.start();
  return [lfo, depth];
}
function cleanInStep(ctx, input, passes, oversample) {
  const small = ctx.createGain();
  small.gain.value = 1 / 8;
  const lines = Array.from({ length: passes }, (_, i) => {
    const line = ctx.createWaveShaper(), top = i === passes - 1 ? 8 : 1;
    line.curve = new Float32Array(1025).map((_2, k) => top * (k / 512 - 1));
    line.oversample = oversample;
    return line;
  });
  chain(input, small, ...lines);
  return [small, ...lines];
}
var distortion = (q) => (ctx, input, output) => {
  const push = ctx.createGain(), shaper = ctx.createWaveShaper(), tone = ctx.createBiquadFilter(), level = ctx.createGain();
  const dry = ctx.createGain(), wet = ctx.createGain(), clean = cleanInStep(ctx, input, 1, "4x");
  shaper.oversample = "4x";
  tone.type = "lowpass";
  tone.Q.value = q;
  chain(input, push, shaper, tone, level, wet, output);
  chain(clean[clean.length - 1], dry, output);
  return [push, shaper, tone, level, dry, wet, ...clean];
};
var BUILD = {
  drive: distortion(0.7),
  fuzz: distortion(1),
  // A little saturation for warmth, then steps.
  crush: (ctx, input, output) => {
    const warm = ctx.createWaveShaper(), steps = ctx.createWaveShaper(), level = ctx.createGain();
    const dry = ctx.createGain(), wet = ctx.createGain(), clean = cleanInStep(ctx, input, 2, "2x");
    warm.oversample = steps.oversample = "2x";
    level.gain.value = 0.7;
    chain(input, warm, steps, level, wet, output);
    chain(clean[clean.length - 1], dry, output);
    return [warm, steps, level, dry, wet, ...clean];
  },
  // A second take beside the first: later, and never quite at its pitch.
  doubler: (ctx, input, output) => {
    const delay = ctx.createDelay(), dry = ctx.createGain(), wet = ctx.createGain();
    chain(input, dry, output);
    chain(input, delay, wet, output);
    return [delay, dry, wet, ...bend(ctx, delay)];
  },
  // Five echoes at Fibonacci times, and five more between them as Density goes past half.
  collage: (ctx, input, output) => {
    const dry = ctx.createGain();
    dry.gain.value = 0.6;
    chain(input, dry, output);
    const taps = Array.from({ length: 10 }, () => {
      const delay = ctx.createDelay(5), level = ctx.createGain();
      chain(input, delay, level, output);
      return [delay, level];
    });
    return [...taps.flat(), dry];
  },
  // Tape: less bass and treble, hiss, and a motor that does not turn evenly.
  cassette: (ctx, input, output, noise) => {
    const low = ctx.createBiquadFilter(), high = ctx.createBiquadFilter();
    low.type = "lowpass";
    high.type = "highpass";
    const hiss = ctx.createBufferSource(), hissFilter = ctx.createBiquadFilter(), hissLevel = ctx.createGain();
    hiss.buffer = noise;
    hiss.loop = true;
    hissFilter.type = "highpass";
    hissFilter.frequency.value = 4e3;
    chain(hiss, hissFilter, hissLevel, output);
    hiss.start();
    const tape = ctx.createDelay();
    chain(input, high, low, tape, output);
    return [low, high, hiss, hissFilter, hissLevel, tape, ...bend(ctx, tape), ...bend(ctx, tape)];
  },
  // The mix is inside the curve: the shaper is oversampled, which delays it, and a dry path
  // beside it would comb.
  broken: (ctx, input, output) => {
    const shaper = ctx.createWaveShaper(), level = ctx.createGain();
    shaper.oversample = "2x";
    chain(input, shaper, level, output);
    return [shaper, level];
  }
};
function buildEffect(ctx, effect, params, input, output, noise) {
  const nodes = BUILD[effect](ctx, input, output, noise);
  effectValues(effect, params).forEach((values, i) => setValues(nodes[i], values));
  return nodes;
}

function generateReverbIR(ctx, duration, decay, brightness = 0.5) {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * duration);
  const impulse = ctx.createBuffer(2, length, sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env = Math.pow(1 - t, decay);
      const noise = Math.random() * 2 - 1;
      const damping = 0.3 + (1 - brightness) * 0.6;
      const dampedNoise = i > 0 ? noise * (1 - damping * t) + data[i - 1] * damping * t : noise;
      data[i] = dampedNoise * env;
    }
  }
  return impulse;
}

var lastEffectParams = /* @__PURE__ */ new WeakMap();
function oldUpdate(ctx, isPlaying, noiseBufferRef, voiceStatesRef, every) {
  const updateModule = (moduleRef, effect, params, type) => {
    const amount = Object.values(params)[0] ?? 0.5;
    if (!moduleRef.current) return;
    const { input, output, effectNodes, currentEffect } = moduleRef.current;
    const before = lastEffectParams.get(moduleRef.current);
    lastEffectParams.set(moduleRef.current, params);
    if (currentEffect === effect && (effect === "none" || effectNodes.length > 0 && isPlaying)) {
      if (before === params) return;
      try {
        moveEffect(ctx, effect, effectNodes, input, before ?? {}, params, { room: generateReverbIR });
      } catch (e) {
        console.warn("Error updating effect:", e);
      }
      return;
    }
    dropEffect(effectNodes);
    try {
      input.disconnect();
    } catch (e) {
      console.warn("Error disconnecting input:", e);
    }
    effectNodes.forEach((node) => {
      try {
        if (node.disconnect) node.disconnect();
        if (node.stop) try {
          node.stop();
        } catch (e) {
        }
        if (node.cleanup) node.cleanup();
      } catch (e) {
        console.warn("Error cleaning up node:", e);
      }
    });
    moduleRef.current.effectNodes = [];
    moduleRef.current.currentEffect = effect;
    if (effect === "none" || !isPlaying) {
      try {
        input.connect(output);
      } catch (e) {
        console.error("Error connecting input to output:", e);
      }
      return;
    }
    const nodes = [];
    try {
      if (type === "character") {
        if (effect === "drive" || effect === "fuzz" || effect === "crush") {
          nodes.push(...buildEffect(ctx, effect, params, input, output, noiseBufferRef.current));
        } else if (effect === "sweeten") {
          const compAmt = params.compression ?? amount;
          const warmthVal = params.warmth ?? 0.3;
          const bassVal = params.bass ?? 0.4;
          const comp = ctx.createDynamicsCompressor();
          comp.threshold.value = -10 - compAmt * 20;
          comp.knee.value = 20;
          comp.ratio.value = 1.5 + compAmt * 3;
          comp.attack.value = 3e-3;
          comp.release.value = 0.15;
          const filter = ctx.createBiquadFilter();
          filter.type = "lowshelf";
          filter.frequency.value = 250;
          filter.gain.value = bassVal * 8;
          const shaper = ctx.createWaveShaper();
          shaper.curve = makeDistortionCurve(1 + warmthVal * 4);
          shaper.oversample = "4x";
          const postGain = ctx.createGain();
          postGain.gain.value = 0.85;
          input.connect(comp);
          comp.connect(filter);
          filter.connect(shaper);
          shaper.connect(postGain);
          postGain.connect(output);
          nodes.push(comp, filter, shaper, postGain);
        } else if (effect === "howl") {
          const driveAmt = params.drive ?? amount;
          const freqVal = params.frequency ?? 0.5;
          const resVal = params.resonance ?? 0.5;
          const shaper = ctx.createWaveShaper();
          shaper.curve = makeDistortionCurve(3 + driveAmt * 12);
          shaper.oversample = "4x";
          const filter = ctx.createBiquadFilter();
          filter.type = "lowpass";
          filter.frequency.value = 400 + freqVal * 2500;
          filter.Q.value = 2 + resVal * 10;
          const postGain = ctx.createGain();
          postGain.gain.value = 0.4 / (1 + resVal * 0.5);
          input.connect(shaper);
          shaper.connect(filter);
          filter.connect(postGain);
          postGain.connect(output);
          nodes.push(shaper, filter, postGain);
        } else if (effect === "swell") {
          const swell = { attack: params.attack ?? amount, sustain: params.sustain ?? 0.7 };
          const swellGain = ctx.createGain();
          swellGain.gain.value = 0;
          const checkSwell = () => {
            const anyActive = voiceStatesRef.current.some((s) => s);
            if (anyActive) {
              swellGain.gain.setTargetAtTime(swell.sustain, ctx.currentTime, 0.5 + (1 - swell.attack) * 2);
            } else {
              swellGain.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
            }
          };
          const stopChecking = every(100, checkSwell);
          input.connect(swellGain);
          swellGain.connect(output);
          nodes.push(swellGain, Object.assign(swell, { disconnect: () => {
          }, cleanup: stopChecking }));
        }
      } else if (type === "movement") {
        if (effect === "doubler") {
          nodes.push(...buildEffect(ctx, effect, params, input, output, noiseBufferRef.current));
        } else if (effect === "vibrato") {
          const rateVal = params.rate ?? amount;
          const depthVal = params.depth ?? 0.5;
          const delay = ctx.createDelay();
          delay.delayTime.value = 5e-3;
          const lfo = ctx.createOscillator();
          const lfoGain = ctx.createGain();
          lfo.frequency.value = 1 + rateVal * 6;
          lfoGain.gain.value = 1e-3 + depthVal * 4e-3;
          lfo.connect(lfoGain);
          lfoGain.connect(delay.delayTime);
          lfo.start();
          input.connect(delay);
          delay.connect(output);
          nodes.push(delay, lfo, lfoGain);
        } else if (effect === "phaser") {
          const rateVal = params.rate ?? amount;
          const depthVal = params.depth ?? 0.5;
          const fbVal = params.feedback ?? 0.4;
          const stages = 8;
          const allPasses = Array.from({ length: stages }, () => {
            const ap = ctx.createBiquadFilter();
            ap.type = "allpass";
            ap.Q.value = 0.5 + depthVal * 2;
            return ap;
          });
          const lfo = ctx.createOscillator();
          const lfoGain = ctx.createGain();
          lfo.frequency.value = 0.1 + rateVal * 1.5;
          lfoGain.gain.value = 800 + depthVal * 2e3;
          lfo.connect(lfoGain);
          const fbGain = ctx.createGain();
          fbGain.gain.value = fbVal * 0.5;
          allPasses.forEach((ap, i) => {
            lfoGain.connect(ap.frequency);
            if (i === 0) input.connect(ap);
            else allPasses[i - 1].connect(ap);
          });
          allPasses[stages - 1].connect(fbGain);
          fbGain.connect(allPasses[0]);
          const dry = ctx.createGain();
          dry.gain.value = 0.5;
          const wet = ctx.createGain();
          wet.gain.value = 0.5;
          input.connect(dry);
          dry.connect(output);
          allPasses[stages - 1].connect(wet);
          wet.connect(output);
          lfo.start();
          nodes.push(...allPasses, lfo, lfoGain, fbGain, dry, wet);
        } else if (effect === "tremolo") {
          const rateVal = params.rate ?? amount;
          const depthVal = params.depth ?? 0.5;
          const tremGain = ctx.createGain();
          const lfo = ctx.createOscillator();
          const lfoGain = ctx.createGain();
          lfo.frequency.value = 1 + rateVal * 10;
          lfoGain.gain.value = depthVal * 0.8;
          const offset = ctx.createConstantSource();
          offset.offset.value = 1 - depthVal * 0.8;
          offset.start();
          lfo.connect(lfoGain);
          lfoGain.connect(tremGain.gain);
          offset.connect(tremGain.gain);
          lfo.start();
          input.connect(tremGain);
          tremGain.connect(output);
          nodes.push(tremGain, lfo, lfoGain, offset);
        } else if (effect === "pitch") {
          const shiftVal = params.shift ?? amount;
          const mixVal = params.mix ?? 0.5;
          const delay = ctx.createDelay();
          const lfo = ctx.createOscillator();
          lfo.type = "sawtooth";
          lfo.frequency.value = 5 + shiftVal * 40;
          const lfoGain = ctx.createGain();
          lfoGain.gain.value = 5e-3 + shiftVal * 5e-3;
          lfo.connect(lfoGain);
          lfoGain.connect(delay.delayTime);
          lfo.start();
          const dry = ctx.createGain();
          dry.gain.value = 1 - mixVal;
          const wet = ctx.createGain();
          wet.gain.value = mixVal;
          input.connect(dry);
          input.connect(delay);
          delay.connect(wet);
          dry.connect(output);
          wet.connect(output);
          nodes.push(delay, lfo, lfoGain, dry, wet);
        } else if (effect === "vortex") {
          const rateVal = params.rate ?? amount;
          const depthVal = params.depth ?? 0.5;
          const fbVal = params.feedback ?? 0.5;
          const delay = ctx.createDelay();
          delay.delayTime.value = 3e-3;
          const feedback = ctx.createGain();
          feedback.gain.value = 0.3 + fbVal * 0.45;
          const fbFilter = ctx.createBiquadFilter();
          fbFilter.type = "lowpass";
          fbFilter.frequency.value = 4e3;
          const lfo = ctx.createOscillator();
          const lfoGain = ctx.createGain();
          lfo.frequency.value = 0.08 + rateVal * 0.4;
          lfoGain.gain.value = 1e-3 + depthVal * 4e-3;
          lfo.connect(lfoGain);
          lfoGain.connect(delay.delayTime);
          lfo.start();
          input.connect(delay);
          delay.connect(fbFilter);
          fbFilter.connect(feedback);
          feedback.connect(delay);
          const dry = ctx.createGain();
          dry.gain.value = 0.6;
          const wet = ctx.createGain();
          wet.gain.value = 0.4;
          input.connect(dry);
          delay.connect(wet);
          dry.connect(output);
          wet.connect(output);
          nodes.push(delay, feedback, fbFilter, lfo, lfoGain, dry, wet);
        }
      } else if (type === "diffusion") {
        if (effect === "cascade") {
          const timeVal = params.time ?? amount;
          const fbAmt = params.feedback ?? 0.5;
          const toneVal = params.tone ?? 0.6;
          const delay = ctx.createDelay(5);
          delay.delayTime.value = 0.2 + timeVal * 0.6;
          const feedback = ctx.createGain();
          feedback.gain.value = 0.25 + fbAmt * 0.45;
          const fbLP = ctx.createBiquadFilter();
          fbLP.type = "lowpass";
          fbLP.frequency.value = 5e3 - toneVal * 2e3;
          const fbHP = ctx.createBiquadFilter();
          fbHP.type = "highpass";
          fbHP.frequency.value = 80 + toneVal * 100;
          input.connect(delay);
          delay.connect(fbLP);
          fbLP.connect(fbHP);
          fbHP.connect(feedback);
          feedback.connect(delay);
          const dry = ctx.createGain();
          dry.gain.value = 0.7;
          const wet = ctx.createGain();
          wet.gain.value = 0.5;
          input.connect(dry);
          dry.connect(output);
          delay.connect(wet);
          wet.connect(output);
          nodes.push(delay, feedback, fbLP, fbHP, dry, wet);
        } else if (effect === "reels") {
          const timeVal = params.time ?? amount;
          const fbAmt = params.feedback ?? 0.5;
          const wowVal = params.wow ?? 0.4;
          const toneVal = params.tone ?? 0.6;
          const delay = ctx.createDelay(5);
          delay.delayTime.value = 0.15 + timeVal * 0.35;
          const feedback = ctx.createGain();
          feedback.gain.value = 0.3 + fbAmt * 0.4;
          const fbLP = ctx.createBiquadFilter();
          fbLP.type = "lowpass";
          fbLP.frequency.value = 3500 - toneVal * 1500;
          const fbHP = ctx.createBiquadFilter();
          fbHP.type = "highpass";
          fbHP.frequency.value = 100;
          const fbSat = ctx.createWaveShaper();
          fbSat.curve = makeDistortionCurve(1.5 + toneVal * 2);
          fbSat.oversample = "2x";
          const lfo = ctx.createOscillator();
          const lfoGain = ctx.createGain();
          lfo.frequency.value = 0.4 + wowVal * 1.2;
          lfoGain.gain.value = 1e-3 + wowVal * 3e-3;
          lfo.connect(lfoGain);
          lfoGain.connect(delay.delayTime);
          lfo.start();
          const flutter = ctx.createOscillator();
          const flutterGain = ctx.createGain();
          flutter.frequency.value = 4 + wowVal * 3;
          flutterGain.gain.value = 2e-4 + wowVal * 3e-4;
          flutter.connect(flutterGain);
          flutterGain.connect(delay.delayTime);
          flutter.start();
          input.connect(delay);
          delay.connect(fbLP);
          fbLP.connect(fbHP);
          fbHP.connect(fbSat);
          fbSat.connect(feedback);
          feedback.connect(delay);
          const dry = ctx.createGain();
          dry.gain.value = 0.65;
          const wet = ctx.createGain();
          wet.gain.value = 0.5;
          input.connect(dry);
          dry.connect(output);
          delay.connect(wet);
          wet.connect(output);
          nodes.push(delay, feedback, fbLP, fbHP, fbSat, lfo, lfoGain, flutter, flutterGain, dry, wet);
        } else if (effect === "echo") {
          const timeVal = params.time ?? amount;
          const fbAmt = params.feedback ?? 0.5;
          const toneVal = params.tone ?? 0.6;
          const modVal = params.modulation ?? 0.3;
          const delay = ctx.createDelay(5);
          delay.delayTime.value = 0.15 + timeVal * 0.8;
          const feedback = ctx.createGain();
          feedback.gain.value = 0.3 + fbAmt * 0.45;
          const fbLP = ctx.createBiquadFilter();
          fbLP.type = "lowpass";
          fbLP.frequency.value = 4e3 - toneVal * 1500;
          const fbHP = ctx.createBiquadFilter();
          fbHP.type = "highpass";
          fbHP.frequency.value = 120;
          const lfo = ctx.createOscillator();
          const lfoGain = ctx.createGain();
          lfo.frequency.value = 0.1 + modVal * 0.4;
          lfoGain.gain.value = 2e-3 + modVal * 4e-3;
          lfo.connect(lfoGain);
          lfoGain.connect(delay.delayTime);
          lfo.start();
          input.connect(delay);
          delay.connect(fbLP);
          fbLP.connect(fbHP);
          fbHP.connect(feedback);
          feedback.connect(delay);
          const dry = ctx.createGain();
          dry.gain.value = 0.65;
          const wet = ctx.createGain();
          wet.gain.value = 0.5;
          input.connect(dry);
          dry.connect(output);
          delay.connect(wet);
          wet.connect(output);
          nodes.push(delay, feedback, fbLP, fbHP, lfo, lfoGain, dry, wet);
        } else if (effect === "space") {
          const sizeVal = params.size ?? amount;
          const decayVal = params.decay ?? 0.5;
          const brightnessVal = params.brightness ?? 0.5;
          const mixVal = params.mix ?? 0.5;
          const predelayVal = params.predelay ?? 0.3;
          const reverbDuration = 2 + sizeVal * 6;
          const reverbDecay = 1.5 - decayVal * 0.7;
          const reverb = ctx.createConvolver();
          reverb.buffer = generateReverbIR(ctx, reverbDuration, reverbDecay, 0.4 + (1 - brightnessVal) * 0.3);
          const preDelay = ctx.createDelay();
          preDelay.delayTime.value = 0.03 + predelayVal * 0.05;
          const reverbHP = ctx.createBiquadFilter();
          reverbHP.type = "highpass";
          reverbHP.frequency.value = 150 + sizeVal * 100;
          const dry = ctx.createGain();
          dry.gain.value = 1 - mixVal * 0.4;
          const wet = ctx.createGain();
          wet.gain.value = 0.3 + mixVal * 0.5;
          input.connect(reverbHP);
          reverbHP.connect(preDelay);
          preDelay.connect(reverb);
          reverb.connect(wet);
          wet.connect(output);
          input.connect(dry);
          dry.connect(output);
          nodes.push(reverb, preDelay, reverbHP, dry, wet);
        } else if (effect === "collage") {
          nodes.push(...buildEffect(ctx, effect, params, input, output, noiseBufferRef.current));
        } else if (effect === "reverse") {
          const timeVal = params.time ?? amount;
          const mixVal = params.mix ?? 0.5;
          const reverb = ctx.createConvolver();
          reverb.buffer = reverseImpulse(ctx, 0.5 + timeVal * 2);
          const dry = ctx.createGain();
          dry.gain.value = 1 - mixVal * 0.4;
          const wet = ctx.createGain();
          wet.gain.value = 0.3 + mixVal * 0.4;
          input.connect(reverb);
          reverb.connect(wet);
          wet.connect(output);
          input.connect(dry);
          dry.connect(output);
          nodes.push(reverb, dry, wet);
        }
      } else if (type === "texture") {
        if (effect === "filter") {
          const cutoff = params.cutoff ?? amount;
          const res = params.resonance ?? 0.3;
          const mode = params.mode ?? 0;
          const filter = ctx.createBiquadFilter();
          filter.type = filterMode(mode);
          filter.frequency.value = filterCutoff(cutoff);
          filter.Q.value = 1 + res * 4;
          input.connect(filter);
          filter.connect(output);
          nodes.push(filter);
        } else if (effect === "squash") {
          const threshVal = params.threshold ?? amount;
          const ratioVal = params.ratio ?? 0.5;
          const attackVal = params.attack ?? 0.3;
          const releaseVal = params.release ?? 0.5;
          const comp = ctx.createDynamicsCompressor();
          comp.threshold.value = -30 - threshVal * 20;
          comp.knee.value = 10;
          comp.ratio.value = 4 + ratioVal * 12;
          comp.attack.value = 1e-3 + attackVal * 0.01;
          comp.release.value = 0.05 + releaseVal * 0.15;
          const shaper = ctx.createWaveShaper();
          shaper.curve = makeDistortionCurve(1 + amount * 4);
          shaper.oversample = "2x";
          const postGain = ctx.createGain();
          postGain.gain.value = 0.8;
          input.connect(comp);
          comp.connect(shaper);
          shaper.connect(postGain);
          postGain.connect(output);
          nodes.push(comp, shaper, postGain);
        } else if (effect === "cassette") {
          nodes.push(...buildEffect(ctx, effect, params, input, output, noiseBufferRef.current));
        } else if (effect === "broken") {
          nodes.push(...buildEffect(ctx, effect, params, input, output, noiseBufferRef.current));
        } else if (effect === "interference") {
          const freqVal = params.frequency ?? amount;
          const amtVal = params.amount ?? 0.3;
          const noise = ctx.createBufferSource();
          noise.buffer = noiseBufferRef.current;
          noise.loop = true;
          const noiseGain = ctx.createGain();
          noiseGain.gain.value = 0.03 * amtVal;
          const filter = ctx.createBiquadFilter();
          filter.type = "bandpass";
          filter.frequency.value = 2e3 + freqVal * 2e3;
          filter.Q.value = 1;
          noise.connect(filter);
          filter.connect(noiseGain);
          noiseGain.connect(output);
          noise.start();
          input.connect(output);
          nodes.push(noise, noiseGain, filter);
        } else if (effect === "radio") {
          const bwVal = params.bandwidth ?? amount;
          const noiseVal = params.noise ?? 0.3;
          const crunchVal = params.crunch ?? 0.4;
          const filter = ctx.createBiquadFilter();
          filter.type = "bandpass";
          filter.frequency.value = 800 + bwVal * 2e3;
          filter.Q.value = 2 + bwVal * 3;
          const noise = ctx.createBufferSource();
          noise.buffer = noiseBufferRef.current;
          noise.loop = true;
          const noiseGain = ctx.createGain();
          noiseGain.gain.value = 0.015 * noiseVal;
          noise.connect(noiseGain);
          noiseGain.connect(output);
          noise.start();
          const shaper = ctx.createWaveShaper();
          const n = Math.floor(4 + (1 - crunchVal) * 12);
          const curve = new Float32Array(8192);
          for (let i = 0; i < 8192; i++) {
            const x = i * 2 / 8192 - 1;
            curve[i] = Math.round(x * n) / n;
          }
          shaper.curve = curve;
          shaper.oversample = "2x";
          const postGain = ctx.createGain();
          postGain.gain.value = 0.75;
          input.connect(filter);
          filter.connect(shaper);
          shaper.connect(postGain);
          postGain.connect(output);
          nodes.push(filter, noise, noiseGain, shaper, postGain);
        }
      }
    } catch (e) {
      console.error("Error setting up effect:", e);
      input.connect(output);
    }
    moduleRef.current.effectNodes = nodes;
  };
  return updateModule;
}
export {
  oldUpdate
};
