// The Rack's voices: src/rack/voices.ts, number for number.
//
//   fold    a sine bent by a second sine (FM), folded over on itself, then closed by a
//           low pass gate, whose level and tone fall together and slow down as they fall
//   ladder  two detuned saws and a sub through a four-pole ladder that saturates inside
//   string  a plucked or bowed string: a tuned delay that loses its top as it rings
//   bell    twelve tuned modes, from harmonic bars to clangorous metal
#pragma once
#include "noise.hpp"
#include "rack_settings.hpp"
#include <vector>

namespace chroma {

constexpr double TAU = 6.283185307179586;

/// Cheap tanh, never past 1.
inline double soft(double x) {
  if (x > 3) return 1;
  if (x < -3) return -1;
  const double s = x * x;
  return x * (27 + s) / (27 + 9 * s);
}

/// Smooth random voltage, -1 to 1: glides to a new random value, never stepping.
class Wander {
public:
  explicit Wander(double rate) : hz(rate) {}
  double step(Noise &noise, double seconds) {
    at += seconds * rate;
    if (at >= 1 || rate == 0) {
      from = to; to = noise.next(); at = 0;
      rate = hz * (0.6 + 0.8 * std::fabs(noise.next()));
    }
    return from + (to - from) * at * at * (3 - 2 * at);
  }
private:
  double hz, from = 0, to = 0, at = 1, rate = 0;
};

class RackVoice {
public:
  RackVoice(double rate, int index);
  /// What the next strike plays, and what an open voice follows.
  double hz = 220, level = 0, bright = 0.5, pan = 0;
  bool open = false;
  double bend = 0;     // cents, from outside: the drone's LFO
  bool follow = false; // bells follow a moving pitch as they ring, not only when struck

  void silence();
  void strike(const RackSettings &s);
  bool quiet() const { return energy < 1e-5; }
  /// About how loud it will be over the next block, for sharing the room among the voices: as
  /// loud as it was, or on its way down from a louder one, by 0 to 10 %.
  double loudness() const { return std::max(heard, energy * 0.95); }
  /// Adds the next `n` samples.
  void render(float *out, int n, const RackSettings &s);
  /// After each BLOCK samples: takes stock of how loud they were.
  void endBlock() { if (ran) energy = std::max(peak, energy * 0.9); heard = peak; peak = 0; ran = false; }

private:
  static constexpr int MODES = 12;
  static constexpr int CONTROL = 16; // samples between updates of the slow things: drift, filters, mode tuning
  using Modes = std::array<double, MODES>;
  double rate, energy = 0, peak = 0, heard = 0, freq = 220;
  bool ran = false;
  Noise noise;
  Wander wanderPitch{0.23}, wanderTone{0.13}, wanderPhase{0.31};
  double driftTone = 0, driftFold = 0;
  // What moves in steps is glided every sample, or a pure low note would crackle.
  double vel = 0, velNow = 0, foldTo = 0, foldNow = 0, foldDrift = 0, timbreNow = 0, bodyNow = 0;
  double env = 0;
  int pulse = 0;
  double p1, p2 = 0, p3, inc = 0;                      // oscillators
  double s1 = 0, s2 = 0, s3 = 0, s4 = 0, g = 0.1, dcX = 0, dcY = 0; // filters
  // Strings: two delays, tuned a hair apart.
  std::vector<float> lineA, lineB;
  int mask, w = 0, burst = 0, burstLen = 1;
  double lenA = 100, lenB = 100, lpA = 0, lpB = 0, loopLp = 0.5, loopGain = 0.99;
  double exLp = 0, exHard = 0.5, pick = 0.2, bow = 0, bowLp = 0, bowLp2 = 0;
  // Modes: turning vectors, so each rings at exactly its own pitch and decay.
  Modes re{}, im{}, cr{}, ci{}, kick{};
  int kickLeft = 0, kickLen = 1, count = 0;
  double tuned = 220;

  void control(const RackSettings &s);
  void tuneModes(const RackSettings &s, double hz);
  void envelope(const RackSettings &s);
  double read(const std::vector<float> &line, double len) const;
  double fold(const RackSettings &s);
  double ladder(const RackSettings &s);
  double string(const RackSettings &s);
  double bell(const RackSettings &s);
};

} // namespace chroma
