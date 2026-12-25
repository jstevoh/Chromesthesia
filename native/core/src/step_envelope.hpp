// The envelope of one step of the drone sequencer: src/lib/stepEnvelope.ts, played instead of
// scheduled. A gate opens at `t` and closes `gate` seconds later: attack, decay to sustain, and
// a release from wherever that got to. A note starts from the level the one before is at.
#pragma once
#include "envelope.hpp"

namespace chroma {

class StepEnvelope {
public:
  explicit StepEnvelope(double sampleRate) : rate(sampleRate) {}

  void play(double t, double peak, double gate, const Adsr &a) {
    const double attack = std::max(SHORTEST, a.attack), g = std::max(SHORTEST, gate), hold = peak * a.sustain;
    start(t);
    if (g <= attack) { t1 = t2 = t + g * rate; v1 = v2 = peak * g / attack; }
    else {
      const double decayed = std::min(g, attack + a.decay);
      t1 = t + attack * rate; v1 = peak;
      t2 = t + decayed * rate; v2 = a.decay > 0 ? peak + (hold - peak) * (decayed - attack) / a.decay : hold;
    }
    let(t + g * rate, std::max(SHORTEST, a.release));
  }
  /// Quiet in 50 ms.
  void stop(double t) { start(t); t1 = t2 = t; v1 = v2 = v0; let(t, 0.05); }

  double levelAt(double t) const {
    if (t >= end) return 0;
    if (t >= off) return v2 * std::exp((off - t) / tau);
    if (t >= t2) return v2;
    if (t >= t1) return v1 + (v2 - v1) * (t - t1) / (t2 - t1);
    return t <= t0 ? v0 : v0 + (v1 - v0) * (t - t0) / (t1 - t0);
  }
  /// Writes the level of each sample. Each is worked out by itself, not from the one before, so that
  /// how the samples are asked for never changes a digit.
  void fill(float *out, Sample from, int n) const { for (int k = 0; k < n; k++) out[k] = static_cast<float>(levelAt(static_cast<double>(from + k))); }

private:
  static constexpr double SHORTEST = 0.005; // s: an attack or release of nothing would click
  double rate;
  // Times are in samples: straight lines to (t1, v1) and (t2, v2), held to `off`, then 60 dB down by `end`.
  double t0 = 0, v0 = 0, t1 = 0, v1 = 0, t2 = 0, v2 = 0, off = 0, end = 0, tau = 1;
  void start(double t) { v0 = levelAt(t); t0 = t; }
  void let(double t, double release) { off = t; end = t + release * rate; tau = release * rate / 7; }
};

} // namespace chroma
