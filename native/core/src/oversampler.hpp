// Bends a sound at two or four times the sample rate, so that the overtones a curve adds fold
// back as little as they do in a browser: a WaveShaperNode's `oversample`, with the filters
// Chromium uses, and so with the same delay of 128 samples at 2x and 192 at 4x.
#pragma once
#include "dsp.hpp"
#include <algorithm>
#include <array>

namespace chroma {

namespace halfband {
constexpr int TAPS = 128;
struct Filters { std::array<float, TAPS> up, down; };
/// Sines cut to length by a Blackman window. `up` makes the samples halfway between two, `down`
/// takes away what lies over half the lower rate; the taps that are zero are left out of it.
inline const Filters &filters() {
  static const Filters made = [] {
    constexpr double PI = 3.141592653589793;
    const auto window = [](double x) { return 0.42 - 0.5 * std::cos(2 * PI * x) + 0.08 * std::cos(4 * PI * x); };
    Filters f{};
    for (int i = 0; i < TAPS; i++) {
      const double a = PI * (i - TAPS / 2 + 0.5), b = PI / 2 * (2 * i + 1 - TAPS);
      f.up[static_cast<size_t>(i)] = static_cast<float>(std::sin(a) / a * window((i + 0.5) / TAPS));
      f.down[static_cast<size_t>(i)] = static_cast<float>(0.5 * std::sin(b) / b * window((2 * i + 1) / (2.0 * TAPS)));
    }
    return f;
  }();
  return made;
}

/// The last samples of a sound, and the new ones after them.
template <int MOST> class Tail {
public:
  float *next() { return kept + TAPS; } // room for the new ones; next()[-k] is k samples before the first
  void done(int n) { std::copy(kept + n, kept + n + TAPS, kept); }
  void clear() { std::fill(kept, kept + TAPS, 0.0f); }
  /// Adds this sound through `taps` to `out`.
  void through(const std::array<float, TAPS> &taps, float *out, int n) {
    for (int j = 0; j < TAPS; j++) {
      const float tap = taps[static_cast<size_t>(j)], *from = kept + TAPS - j;
      for (int k = 0; k < n; k++) out[k] += tap * from[k];
    }
  }
private:
  float kept[TAPS + MOST]{};
};

/// To twice the rate and back, at most MOST samples at once.
template <int MOST> class Doubler {
public:
  Doubler() : f(filters()) {}
  void up(const float *x, float *twice, int n) {
    float between[MOST]{};
    std::copy(x, x + n, before.next());
    before.through(f.up, between, n);
    for (int k = 0; k < n; k++) { twice[2 * k] = before.next()[k - TAPS / 2]; twice[2 * k + 1] = between[k]; }
    before.done(n);
  }
  void down(const float *twice, float *x, int n) {
    for (int k = 0; k < n; k++) { even.next()[k] = twice[2 * k]; odd.next()[k] = k ? twice[2 * k - 1] : last; }
    last = twice[2 * n - 1];
    for (int k = 0; k < n; k++) x[k] = 0.5f * even.next()[k - TAPS / 2];
    odd.through(f.down, x, n);
    even.done(n); odd.done(n);
  }
  void clear() { before.clear(); even.clear(); odd.clear(); last = 0; }
private:
  const Filters &f;
  Tail<MOST> before, even, odd;
  float last = 0;
};
} // namespace halfband

/// One channel. Make it on the control thread; the rest takes no memory.
class Oversampler {
public:
  explicit Oversampler(int times) : four(times == 4) {} // 2 or 4
  int delay() const { return four ? 192 : 128; } // samples
  void clear() { outer.clear(); inner.clear(); }
  /// Puts x[0..n) through `shape`, a function of one sample. At most BLOCK samples.
  template <class Shape> void process(float *x, int n, Shape shape) {
    float two[2 * BLOCK], more[4 * BLOCK];
    outer.up(x, two, n);
    if (four) {
      inner.up(two, more, 2 * n);
      for (int k = 0; k < 4 * n; k++) more[k] = shape(more[k]);
      inner.down(more, two, 2 * n);
    } else for (int k = 0; k < 2 * n; k++) two[k] = shape(two[k]);
    outer.down(two, x, n);
  }
private:
  bool four;
  halfband::Doubler<BLOCK> outer;
  halfband::Doubler<2 * BLOCK> inner;
};

} // namespace chroma
