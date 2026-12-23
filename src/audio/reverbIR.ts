// A reverb impulse response: stereo noise with a power-law decay that darkens as it goes.
export function generateReverbIR(ctx: BaseAudioContext, duration: number, decay: number, brightness: number = 0.5): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * duration);
  const impulse = ctx.createBuffer(2, length, sampleRate);
  // Pre-compute per-sample decay with high-frequency damping
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const t = i / length;
      // Exponential decay envelope
      const env = Math.pow(1 - t, decay);
      // High-frequency damping: reduce brightness over time
      const noise = Math.random() * 2 - 1;
      // Simple lowpass: blend current noise with previous sample
      const damping = 0.3 + (1 - brightness) * 0.6; // 0.3 (bright) to 0.9 (dark)
      const dampedNoise = i > 0 ? noise * (1 - damping * t) + data[i - 1] * damping * t : noise;
      data[i] = dampedNoise * env;
    }
  }
  return impulse;
}
