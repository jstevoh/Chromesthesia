// What the effects are built from, each part as its Web Audio node behaves in Chromium. All
// work on both sides at once, on at most BLOCK samples; none takes memory once it is made.
#pragma once
#include "dsp.hpp"
#include "oversampler.hpp"
#include "wave.hpp"
#include <vector>

namespace chroma {

/// The sound going through an effect.
struct Sound {
  float at[2][BLOCK]{};
  float *operator[](int side) { return at[side]; }
  const float *operator[](int side) const { return at[side]; }
};

/// Gives sliders their places: at once when an effect starts, gliding when it plays already.
struct Aim {
  bool first;
  double now, tau;
  void operator()(Glide &g, double v) const { if (first) g = Glide(v); else g.to(v, now, tau); }
};

/// Multiplies both sides by a gliding level.
inline void scale(Sound &x, Glide &level, Sample from, int n) {
  float g[BLOCK];
  level.fill(g, from, n);
  for (int c = 0; c < 2; c++) for (int k = 0; k < n; k++) x[c][k] *= g[k];
}
inline void scale(Sound &x, float level, int n) { for (int c = 0; c < 2; c++) for (int k = 0; k < n; k++) x[c][k] *= level; }
inline void add(Sound &to, const Sound &x, int n) { for (int c = 0; c < 2; c++) for (int k = 0; k < n; k++) to[c][k] += x[c][k]; }

/// A BiquadFilterNode for both sides, or several alike one after another. Q is in dB for a lowpass and a highpass, plain for the others.
class Filter {
public:
  enum Kind { LOWPASS, HIGHPASS, BANDPASS, ALLPASS, LOWSHELF };
  Glide hz, q;
  double gain = 0; // dB, of a shelf; set it before the first sound or with again()
  Filter(double r, Kind k, double hertz = 350, double Q = 1, int count = 1) : hz(hertz), q(Q), rate(r), kind(k), stages(count) {}
  void setKind(Kind k) { if (k != kind) { kind = k; setHz = NAN; } }
  void again() { setHz = NAN; }
  void clear() { for (auto &side : states) for (State &s : side) s = {}; setHz = NAN; }
  void process(Sound &x, Sample from, int n) {
    float f[BLOCK], Q[BLOCK];
    hz.fill(f, from, n);
    q.fill(Q, from, n);
    process(x, f, Q, from, n);
  }
  /// With a pitch worked out elsewhere. It is looked at every STEP samples.
  void process(Sound &x, const float *f, const float *Q, Sample from, int n) {
    for (int k = 0; k < n;) {
      if (f[k] != setHz || Q[k] != setQ) shape(setHz = f[k], setQ = Q[k]);
      const int end = std::min(n, k + STEP - static_cast<int>((from + k) % STEP));
      for (int c = 0; c < 2; c++) for (int stage = 0; stage < stages; stage++) {
        State s = states[c][stage];
        float *y = x[c];
        for (int j = k; j < end; j++) {
          const double in = y[j], out = b0 * in + b1 * s.x1 + b2 * s.x2 - a1 * s.y1 - a2 * s.y2;
          s = {in, s.x1, out, s.y1};
          y[j] = static_cast<float>(out);
        }
        if (std::fabs(s.y1) + std::fabs(s.y2) < 1e-20) s.y1 = s.y2 = 0;
        states[c][stage] = s;
      }
      k = end;
    }
  }
private:
  static constexpr int STEP = 2, MOST = 8;
  struct State { double x1 = 0, x2 = 0, y1 = 0, y2 = 0; } states[2][MOST]; // the form matters while a filter moves
  double rate;
  Kind kind;
  int stages;
  float setHz = NAN, setQ = NAN;
  double b0 = 1, b1 = 0, b2 = 0, a1 = 0, a2 = 0;

  void straight(double level) { b0 = level; b1 = b2 = a1 = a2 = 0; }
  void shape(double hertz, double Q) {
    const double cutoff = std::clamp(hertz / (rate / 2), 0.0, 1.0);
    if (cutoff <= 0) return straight(kind == LOWPASS || kind == BANDPASS ? 0 : kind == LOWSHELF ? 1 : 1);
    if (cutoff >= 1) return straight(kind == HIGHPASS || kind == BANDPASS ? 0 : kind == LOWSHELF ? std::pow(10, gain / 20) : 1);
    const double w = 3.141592653589793 * cutoff, c = std::cos(w), s = std::sin(w);
    const bool decibels = kind == LOWPASS || kind == HIGHPASS;
    const double alpha = s / (2 * (decibels ? std::pow(10, Q / 20) : std::max(1e-4, Q)));
    double a0 = 1 + alpha, A1 = -2 * c, A2 = 1 - alpha;
    switch (kind) {
      case LOWPASS: b0 = b2 = (1 - c) / 2; b1 = 1 - c; break;
      case HIGHPASS: b0 = b2 = (1 + c) / 2; b1 = -1 - c; break;
      case BANDPASS: b0 = alpha; b1 = 0; b2 = -alpha; break;
      case ALLPASS: b0 = 1 - alpha; b1 = -2 * c; b2 = 1 + alpha; break;
      case LOWSHELF: {
        const double A = std::pow(10, gain / 40), bend = std::sqrt(2 * A) * s; // a slope of 1
        b0 = A * (A + 1 - (A - 1) * c + bend); b1 = 2 * A * (A - 1 - (A + 1) * c); b2 = A * (A + 1 - (A - 1) * c - bend);
        a0 = A + 1 + (A - 1) * c + bend; A1 = -2 * (A - 1 + (A + 1) * c); A2 = A + 1 + (A - 1) * c - bend;
      }
    }
    b0 /= a0; b1 /= a0; b2 /= a0; a1 = A1 / a0; a2 = A2 / a0;
  }
};

/// A slow wave that moves a delay, a filter or a level. It starts at zero, going up.
class Lfo {
public:
  Glide hz, depth;
  Lfo(double r, const Wave *w) : rate(r), wave(w), osc(r) { clear(); }
  void clear() { osc = Oscillator(rate); osc.set(wave); }
  /// Adds the wave to `out`.
  void add(float *out, Sample from, int n) {
    float x[BLOCK], f[BLOCK];
    hz.fill(f, from, n);
    osc.fill(x, f, n);
    depth.fill(f, from, n);
    for (int k = 0; k < n; k++) out[k] += x[k] * f[k];
  }
private:
  double rate;
  const Wave *wave;
  Oscillator osc;
};

/// The last `seconds` of a sound, read back at any time between two samples.
class DelayLine {
public:
  DelayLine(double r, double seconds) : rate(r), longest(static_cast<float>(seconds)) {
    size_t size = 1;
    while (size < static_cast<size_t>(seconds * r) + BLOCK + 2) size *= 2;
    for (auto &s : kept) s.assign(size, 0);
    mask = size - 1;
  }
  /// What was written before counts as silence from now on, without touching the memory.
  void clear() { written = 0; }
  void write(const Sound &x, int n) {
    for (int c = 0; c < 2; c++) for (int k = 0; k < n; k++) { const float v = x[c][k]; kept[c][(written + static_cast<size_t>(k)) & mask] = std::fabs(v) < 1e-20f ? 0 : v; }
    written += static_cast<size_t>(n);
  }
  /// The samples just written, `seconds` late, times `level`, added to `out`.
  void read(Sound &out, const float *seconds, const float *level, int n) const {
    for (int k = 0; k < n; k++) {
      const double late = static_cast<double>(std::clamp(seconds[k], 0.0f, longest)) * rate;
      const auto whole = static_cast<size_t>(late);
      const auto part = static_cast<float>(late - static_cast<double>(whole));
      const size_t at = written - static_cast<size_t>(n - k), now = at - whole; // wraps under 0 when nothing was there
      if (whole > at) continue;
      const bool more = whole + 1 <= at;
      for (int c = 0; c < 2; c++) {
        const float a = kept[c][now & mask], b = more ? kept[c][(now - 1) & mask] : 0;
        out[c][k] += (a + (b - a) * part) * level[k];
      }
    }
  }
private:
  double rate;
  float longest;
  std::vector<float> kept[2];
  size_t mask, written = 0;
};

/// The way back of a feedback loop. Chromium hands it on a block late, on top of the delay in
/// the loop, and the patches were tuned with that.
class Return {
public:
  void clear() { *this = {}; }
  /// Adds what came back a block ago. Then `give` it the same number of samples.
  void take(Sound &x, int n) const { for (int c = 0; c < 2; c++) for (int k = 0; k < n; k++) x[c][k] += kept[c][(at + k) % BLOCK]; }
  void give(const Sound &x, int n) {
    for (int c = 0; c < 2; c++) for (int k = 0; k < n; k++) kept[c][(at + k) % BLOCK] = x[c][k];
    at = (at + n) % BLOCK;
  }
private:
  float kept[2][BLOCK]{};
  int at = 0;
};

/// The clean sound beside one that has been through oversampled curves, late by as much.
class InStep {
public:
  explicit InStep(int samples) : late(samples) {}
  void clear() { for (auto &s : kept) std::fill(s, s + MOST, 0.0f); }
  void process(Sound &x, int n) {
    for (int c = 0; c < 2; c++) {
      float *k = kept[c];
      std::copy(x[c], x[c] + n, k + late);
      std::copy(k, k + n, x[c]);
      std::copy(k + n, k + n + late, k);
    }
  }
private:
  static constexpr int MOST = 256 + BLOCK;
  int late;
  float kept[2][MOST]{};
};

/// The curves, for a sample. The web's are tables whose middle is half a point under zero, which
/// adds a constant hair to all that plays. That is left out here, or no reverb after a curve could
/// rest in silence (section 36 of PLAN.md).
struct Tanh {
  float amount, under = 0; // `under` puts that half point back, where steps follow and swallow it
  float operator()(float x) const { return std::tanh(amount * (std::clamp(x, -1.0f, 1.0f) - under)); }
};
/// `n` steps to each side of zero, mixed with the straight line. A quiet sound crosses few steps,
/// so they sit exactly where the web's table has them, each with the table's short slope.
struct Steps {
  float n, mix;
  static constexpr int POINTS = 8192;
  float step(float point) const { return std::floor((point * (2.0f / POINTS) - 1) * n + 0.5f) / n; }
  float operator()(float x) const {
    x = std::clamp(x, -1.0f, 1.0f);
    const float place = (x + 1) * 0.5f * (POINTS - 1), point = std::floor(place), a = step(point);
    return (1 - mix) * x + mix * (a + (step(point + 1) - a) * (place - point));
  }
};

template <class Curve> class Shaper {
public:
  Curve curve{};
  explicit Shaper(int times) : sides{Oversampler(times), Oversampler(times)} {}
  int delay() const { return sides[0].delay(); }
  void clear() { for (auto &s : sides) s.clear(); }
  void process(Sound &x, int n) { for (int c = 0; c < 2; c++) sides[c].process(x[c], n, curve); }
private:
  Oversampler sides[2];
};

} // namespace chroma
