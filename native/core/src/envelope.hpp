// The scanner voices' gate envelopes: src/audio/scannerEnvelope.ts, played instead of scheduled.
#pragma once
#include "dsp.hpp"

namespace chroma {

struct Adsr { double attack, decay, sustain, release; }; // seconds, and a level

inline Adsr envelopeTimes(const Adsr &sliders, const Adsr &trait) {
  return {
    std::max(0.03, std::min(1.0, sliders.attack) * trait.attack * 2),
    std::max(0.02, std::min(1.0, sliders.decay) * trait.decay * 2),
    std::min(1.0, std::max(0.1, sliders.sustain * trait.sustain)),
    std::max(0.05, sliders.release * trait.release * 3),
  };
}

/// Times are in samples, and may be a little ahead of what is being played.
class Gate {
public:
  explicit Gate(double sampleRate) : rate(sampleRate) {}

  double levelAt(double t) const { return level(parts[partAt(t)], t); }

  /// Closed, and too quiet to hear from `t` on.
  bool over(double t) const { return stage != Stage::open && t >= parts[count - 1].t0 && levelAt(t) < 1e-6; }

  /// Attack to 1, then decay to sustain.
  void open(double t, const Adsr &a) {
    const double t1 = t + a.attack * rate;
    decayTau = a.decay * rate / 4; // e^-4: within 2 % of sustain at its end
    decayEnd = t1 + a.decay * rate;
    push({t, levelAt(t), t1, 1, a.sustain, decayTau});
    stage = Stage::open;
  }
  /// While open: the sustain the picture asks for now.
  void track(double t, double sustain) {
    Part &now = parts[count - 1];
    if (stage != Stage::open || std::fabs(sustain - now.target) < 0.002) return;
    if (t < now.t1) now.target = sustain;
    else approach(t, sustain, t < decayEnd ? decayTau : 0.08 * rate);
  }
  void close(double t, double release) {
    push({t, levelAt(t), t + release * rate, 0, 0, 0});
    stage = Stage::release;
  }
  void fade(double t, double tau) {
    if (stage == Stage::fade) return;
    approach(t, 0, tau * rate);
    stage = Stage::fade;
  }

  /// Multiplies `x` by the envelope.
  void apply(float *x, Sample from, int n) {
    for (int k = 0; k < n;) {
      const double t = static_cast<double>(from + k);
      const int p = partAt(t);
      const Part &s = parts[p];
      int end = n;
      const auto until = [&](double when) { if (when > t && when < static_cast<double>(from + end)) end = static_cast<int>(std::ceil(when) - static_cast<double>(from)); };
      if (p + 1 < count) until(parts[p + 1].t0);
      if (t < s.t1) until(s.t1);
      double v = level(s, t);
      if (t < s.t0) { // the oldest there is, and still ahead: several were asked for within its 10 ms
        until(s.t0);
        for (; k < end; k++) x[k] *= static_cast<float>(v);
      } else if (t < s.t1) {
        const double step = (s.v1 - s.v0) / (s.t1 - s.t0);
        for (; k < end; k++, v += step) x[k] *= static_cast<float>(v);
      } else if (s.tau > 0) {
        const double keep = std::exp(-1 / s.tau);
        for (; k < end; k++, v = s.target + (v - s.target) * keep) x[k] *= static_cast<float>(v);
      } else for (; k < end; k++) x[k] *= static_cast<float>(v);
    }
  }

private:
  // From t0 a straight line to (t1, v1), then an approach to `target` (tau 0: stay).
  struct Part { double t0, v0, t1, v1, target, tau; };
  enum class Stage { open, release, fade };
  static constexpr int ROOM = 4; // what plays now, and what is asked for ahead
  Part parts[ROOM]{};
  int count = 1;
  double rate, decayTau = 1, decayEnd = 0;
  Stage stage = Stage::fade;

  static double level(const Part &s, double t) {
    if (t < s.t1) return t <= s.t0 ? s.v0 : s.v0 + (s.v1 - s.v0) * (t - s.t0) / (s.t1 - s.t0);
    return s.tau > 0 ? s.target + (s.v1 - s.target) * std::exp(-(t - s.t1) / s.tau) : s.v1;
  }
  int partAt(double t) const { int i = count - 1; while (i > 0 && parts[i].t0 > t) i--; return i; }
  void push(const Part &next) {
    while (count > 1 && parts[count - 1].t0 >= next.t0) count--;
    if (count == ROOM) { for (int k = 1; k < ROOM; k++) parts[k - 1] = parts[k]; count--; }
    parts[count++] = next;
  }
  void approach(double t, double target, double tau) { const double v = levelAt(t); push({t, v, t, v, target, tau}); }
};

} // namespace chroma
