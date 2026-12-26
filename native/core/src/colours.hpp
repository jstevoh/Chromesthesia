// Colour as an instrument (PLAN 14d, S7), after EyeMusic (Abboud, Amedi and others, 2014). The
// picture's main colours are found once for each picture; a scan point then plays the instrument
// and the octaves of the colour under it. No web module: only the apps have this.
#pragma once
#include "dsp.hpp"
#include "pitch.hpp"
#include <cstdint>
#include <vector>

namespace chroma {

constexpr int FEWEST_COLOURS = 2, MOST_COLOURS = 6, TONE_PARTIALS = 16;
/// How loud each partial of a tone is, from the first. Their power adds up to 1.
struct Partials { float of[TONE_PARTIALS]; };

constexpr int INSTRUMENTS = 6;
extern const char *const INSTRUMENT_NAMES[INSTRUMENTS];
extern const Partials INSTRUMENT_TONES[INSTRUMENTS];

/// Black is silence: how much of a colour's light counts, 0 for black, 1 from a deep navy up.
double lit(const Lab &colour);

/// A picture's main colours from dark to light, which is also from low to high. Black is none of
/// them, so an all black picture has no colour.
struct Palette {
  struct One {
    Lab at;
    double r, g, b;  // 0 to 255
    double share;    // of the picture
    int instrument;  // no two colours of a picture have the same
    Partials row;    // the tone of the row of the picture that has the most of it
  } of[MOST_COLOURS]{};
  int count = 0;
  /// The colour nearest to this one. The one a voice has (or -1) gives way only to one clearly nearer.
  int nearest(const Lab &colour, int had) const;
};
/// The palettes for every number of colours that may be asked for.
struct Palettes {
  Palette of[MOST_COLOURS - FEWEST_COLOURS + 1];
  const Palette &with(int colours) const { return of[std::clamp(colours, FEWEST_COLOURS, MOST_COLOURS) - FEWEST_COLOURS]; }
};

/// Finds them. A frame that follows from the one before keeps its colours' places and
/// instruments; after a cut, and for a new picture, what came before makes no difference.
class PaletteMaker {
public:
  const Palettes &read(const uint8_t *rgba, int w, int h);
  const Palettes &last() const { return palettes; }
private:
  std::vector<Lab> before;
  Palettes palettes;
};

/// The note of a point: its colour's place gives the octaves, `trait` (0 to 1) the note in one of them.
double colourPitch(int place, int count, double spread, double baseFreq, double freqRange, double trait);

/// A tone made of its partials, so that one can turn into another without a click.
class Tone {
public:
  explicit Tone(double r) : rate(r) {}
  void set(const Partials &p) { to = p; }
  /// At once, for a tone that nobody hears yet.
  void jump(const Partials &p, double hz) { to = p; for (int k = 0; k < TONE_PARTIALS; k++) { now[k] = p.of[k] * fits(k, hz); move[k] = 0; } }
  void fill(float *out, const float *hz, Sample from, int n);
private:
  static constexpr int STEP = 16; // the partials' levels are worked out every so many samples
  double rate, phase = 0;
  Partials to{};
  float now[TONE_PARTIALS]{}, move[TONE_PARTIALS]{};
  /// 0 for a partial too high for the sample rate.
  float fits(int k, double hz) const { return static_cast<float>(std::clamp(10 - 20 * (k + 1) * hz / rate, 0.0, 1.0)); }
};

} // namespace chroma
