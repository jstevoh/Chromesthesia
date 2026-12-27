// A compressor that behaves as DynamicsCompressorNode does in Chrome and Safari: 6 ms of
// look-ahead, a release that slows as it lets go, and make-up gain. The patches were levelled
// through it, so the limiter and the effects that squash need the same one.
//
// The method and the release curve's numbers are those of WebKit and Blink's
// DynamicsCompressorKernel, which is Copyright (C) 2011 Google Inc. All rights reserved, used
// under its BSD licence: see native/THIRD-PARTY.md.
#pragma once
#include <vector>

namespace chroma {

class Compressor {
public:
  struct Settings { double thresholdDb, kneeDb, ratio, attack, release; };
  explicit Compressor(double rate);
  void set(const Settings &s);
  /// As it was when made, but for its settings.
  void clear();
  /// In place, both sides by one gain.
  void process(float *left, float *right, int n);
  /// dB being taken away now, 0 or more.
  double reduction() const { return taken; }
  size_t delaySamples() const { return ahead; } // it looks this far ahead

private:
  static constexpr int DIVISION = 32; // samples between looks at the gain it is heading for
  double rate;
  Settings settings{0, 30, 1, 0.003, 0.25};
  double bend = 1, linearThreshold = 1, kneeEnd = 1, kneeEndDb = 0, kneeEndOut = 0, makeUp = 1;
  double release[5]{};
  double average = 0, gain = 1, deepest = -1, speed = 1, wanted = 1, taken = 0;
  int until = 0;
  std::vector<float> delay[2];
  size_t at = 0, ahead;

  double knee(double x, double k) const;
  double slopeAt(double x, double k) const;
  double shape(double x, double k) const;
  void look();
};

} // namespace chroma
