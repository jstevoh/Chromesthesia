// A reverb by convolution that adds no delay, as ConvolverNode does, and the impulses it plays.
//
//   auto room = std::make_shared<const Impulse>(roomImpulse(rate, 4, 1.2, 0.4, seed), rate);
//   Convolver reverb(room);                // both on the control thread: they take memory
//   reverb.render(inL, inR, outL, outR, n);  // the audio thread; any n; out may be in
//
// To change the impulse, make a new Convolver and hand it over; the old one can ring out.
// The first 128 samples of the impulse are worked out one by one, the next 4,000 by transforms
// of 128 samples, and the rest by transforms of 2,048 whose work is spread over the 2,048
// samples before they are heard, so that no buffer takes much longer than another. It cuts
// time by its own count, so the host's buffer size changes nothing. In silence it rests.
#pragma once
#include "fft.hpp"
#include <cstdint>
#include <memory>
#include <vector>

namespace chroma {

/// Left and right, equally long.
struct Stereo { std::vector<float> left, right; };

/// Noise that dies away and darkens: generateReverbIR of src/audio/reverbIR.ts, whose
/// `brightness` is 0 to 1.
Stereo roomImpulse(double rate, double seconds, double decay, double brightness, uint32_t seed);

/// An impulse made ready to play. It never changes, so several convolvers can share one.
class Impulse {
public:
  /// Levelled as ConvolverNode's `normalize` does, unless told not to.
  Impulse(const Stereo &sound, double rate, bool normalize = true);
private:
  friend class Convolver;
  size_t length;
  std::vector<float> head[2];
  std::vector<float> small, large; // spectra, part after part
  int smalls = 0, larges = 0;
};

class Convolver {
public:
  explicit Convolver(std::shared_ptr<const Impulse> impulse);
  /// Only the reverb: the caller mixes in the dry sound.
  void render(const float *inLeft, const float *inRight, float *left, float *right, int n);

private:
  /// Sound cut into blocks of one size, each block's spectrum times each part of the impulse.
  struct Stage {
    Stage(int block, int parts);
    int block, parts, newest = 0;
    const Fft &fft;
    std::vector<float> window[2]; // the block before and this one
    std::vector<float> past;      // the spectra of the last blocks, in a ring
    std::vector<float> sum, re, im, spare;
    void push();
    void multiply(const std::vector<float> &impulse, int from, int to);
    void finish(std::vector<float> out[2]);
  };
  std::shared_ptr<const Impulse> impulse;
  Stage small, large;
  std::vector<float> soon[2], later[2], playing[2]; // the small stage's; the large one's, being made and heard
  int at = 0, step = 0; // samples into the small block; small blocks into the large one
  int64_t quiet, rest;  // samples of silence so far, and after how many nothing rings
  void blockDone();
};

} // namespace chroma
