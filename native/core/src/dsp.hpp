// The parts sounds are built from. Each does what its Web Audio node does in a browser, so
// that a patch sounds the same in both; time is counted in samples.
#pragma once
#include <algorithm>
#include <cassert>
#include <cmath>
#include <cstdint>

namespace chroma {

using Sample = int64_t; // samples since the engine started
constexpr int BLOCK = 128; // the most samples worked on at once

/// A value that glides, as an AudioParam under setTargetAtTime does. A move may be asked for a
/// little ahead; one for a moment before those that wait takes their place.
class Glide {
public:
  explicit Glide(double v = 0) : value(v), target(v) {}
  // Times are in samples, and may fall between two.
  void jump(double v, double at) { add({at, v, 0}); }
  /// Towards `v`, two thirds of the way in each `tau` samples.
  void to(double v, double at, double tau) { add({at, v, tau}); }
  bool still() const { return !waiting && value == target; }
  double now() const { return value; }
  /// The highest it is, or is on its way to.
  double highest() const { double most = std::max(value, target); for (int k = 0; k < waiting; k++) most = std::max(most, moves[k].v); return most; }
  void fill(float *out, Sample from, int n) {
    if (still()) { std::fill(out, out + n, static_cast<float>(value)); return; }
    for (int k = 0; k < n; k++) {
      while (waiting && moves[0].at <= static_cast<double>(from + k)) take(static_cast<double>(from + k));
      out[k] = static_cast<float>(value);
      value += (target - value) * rate;
      if (std::fabs(target - value) < 1e-9 * (1 + std::fabs(target))) value = target;
    }
  }
private:
  struct Move { double at, v, tau; }; // tau 0: at once
  static constexpr int ROOM = 4;
  Move moves[ROOM]{};
  int waiting = 0;
  double value, target, rate = 0;
  void take(double now) {
    const Move &m = moves[0];
    target = m.v;
    rate = m.tau > 0 ? 1 - std::exp(-1 / m.tau) : 1;
    value = m.tau > 0 ? target + (value - target) * std::exp(-(now - m.at) / m.tau) : target;
    waiting--;
    for (int k = 0; k < waiting; k++) moves[k] = moves[k + 1];
  }
  void add(Move m) {
    // As when the steps are switched on just after a scan, whose moves are 10 ms ahead.
    while (waiting && moves[waiting - 1].at > m.at) waiting--;
    if (waiting == ROOM) take(moves[0].at);
    moves[waiting++] = m;
  }
};

/// A lowpass, as BiquadFilterNode's: its Q is in dB.
class Lowpass {
public:
  void set(double hz, double q, double rate) {
    const double cutoff = std::clamp(hz / (rate / 2), 0.0, 1.0);
    if (cutoff >= 1) { b0 = 1; b1 = b2 = a1 = a2 = 0; return; }
    const double w = 3.141592653589793 * cutoff, c = std::cos(w), alpha = std::sin(w) / (2 * std::pow(10, q / 20)), a0 = 1 + alpha;
    b0 = b2 = (1 - c) / 2 / a0; b1 = (1 - c) / a0;
    a1 = -2 * c / a0; a2 = (1 - alpha) / a0;
  }
  float next(double x) {
    const double y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = std::fabs(y) < 1e-20 ? 0 : y;
    return static_cast<float>(y);
  }
private:
  double b0 = 1, b1 = 0, b2 = 0, a1 = 0, a2 = 0, x1 = 0, x2 = 0, y1 = 0, y2 = 0;
};

} // namespace chroma
