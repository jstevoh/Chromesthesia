// The last stage before the speakers: a limiter, then a soft clip no sample passes. It is
// buildOutputStage of src/audio/headroom.ts.
#pragma once
#include "compressor.hpp"
#include <algorithm>
#include <cassert>
#include <cmath>

namespace chroma {

class OutputStage {
public:
  explicit OutputStage(double rate) : limiter(rate) { setCeiling(-1); }
  void setCeiling(double db) {
    if (db == ceilingDb) return;
    ceilingDb = db;
    const double threshold = db - 2;
    limiter.set({threshold, 0, 20, 0.001, 0.12});
    undoMakeUp = std::pow(10, 0.6 * (threshold - threshold / 20) / 20);
    const double ceiling = std::pow(10, db / 20), knee = ceiling * 0.8, room = ceiling - knee;
    for (int i = 0; i < CURVE; i++) {
      const double x = (static_cast<double>(i) / (CURVE - 1) * 2 - 1) * RANGE, a = std::fabs(x);
      curve[i] = static_cast<float>(std::copysign(std::min(a <= knee ? a : knee + room * std::tanh((a - knee) / room), ceiling), x));
    }
  }
  void process(float *left, float *right, int n) {
    limiter.process(left, right, n);
    for (float *side : {left, right}) for (int k = 0; k < n; k++) side[k] = clip(static_cast<float>(side[k] * undoMakeUp));
  }
  double reduction() const { return limiter.reduction(); }
  size_t delaySamples() const { return limiter.delaySamples(); }
private:
  static constexpr int CURVE = 4096;
  static constexpr double RANGE = 4; // the curve covers four times full scale
  Compressor limiter;
  double ceilingDb = 0, undoMakeUp = 1;
  float curve[CURVE]{};
  float clip(float x) const {
    const float place = std::clamp((x / static_cast<float>(RANGE) + 1) * 0.5f * (CURVE - 1), 0.0f, static_cast<float>(CURVE - 1));
    assert(!std::isnan(place));
    if (std::isnan(place)) return 0; // it has no place in the curve: silence, and the host lives on
    const int i = std::min(static_cast<int>(place), CURVE - 2);
    return curve[i] + (curve[i + 1] - curve[i]) * (place - static_cast<float>(i));
  }
};

} // namespace chroma
