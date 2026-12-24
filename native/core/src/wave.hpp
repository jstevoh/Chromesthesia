// Waveforms as tables, one for each third of an octave, each with only the partials that fit
// under half the sample rate there. Built as the Web Audio specification describes an
// OscillatorNode, with the table sizes browsers use, so the two sound alike.
#pragma once
#include <cmath>
#include <memory>
#include <vector>

namespace chroma {

class Wave {
public:
  static constexpr int SIZE = 4096, PARTIALS = SIZE / 2, PER_OCTAVE = 3;
  /// Partials from the first, as cosine and sine parts. `level` 0 brings the peak to 1.
  Wave(const std::vector<double> &cosines, const std::vector<double> &sines, double level, double rate);
  struct Pair { const float *more, *fewer; float mix; }; // `mix` of the one with fewer partials
  Pair at(float hz) const;
private:
  float lowest;
  std::vector<std::shared_ptr<std::vector<float>>> ranges;
};

/// Every wave a voice can play.
struct Waves {
  explicit Waves(double rate);
  /// The chosen wave (its place in the saved patch's list), or by hue for `auto`.
  const Wave *pick(int chosen, int voice, int voices, double hue) const;
  Wave sine, triangle, square, sawtooth, organ, brass, strings, electricPiano;
  std::vector<Wave> tones; // one a voice, when there are few
};

class Oscillator {
public:
  explicit Oscillator(double rate) : step(Wave::SIZE / rate) {}
  void set(const Wave *w) { wave = w; }
  void fill(float *out, const float *hz, int n);
  /// Moves on unheard, so that waves keep their places beside each other: `hz` is the sum of
  /// the samples' pitches.
  void skip(double hz) { phase = std::fmod(phase + hz * step, Wave::SIZE); }
private:
  const Wave *wave = nullptr;
  double phase = 0, step;
};

} // namespace chroma
