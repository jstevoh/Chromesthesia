// Landscape mode (PLAN 14i, roadmap 2.08): the picture's brightness is a landscape, and the loop
// that a scan point's path draws over it is that point's wave. The app's own: the web has none.
//
// The scanner keeps its pitches, gates, filters and places; only each voice's wave comes from
// here. A loop goes round once a cycle of the voice's note, so the note is as exact as an
// oscillator's, and only the partials that fit under half the sample rate are played.
//
//   the path's formulas → Loops, off the audio thread: one closed round for each point
//   the loop, drawn small around where the point is now (Reach) → the heights under it
//   → their partials, fewer of them the more Smooth → a table, faded in over the one before
#pragma once
#include "dsp.hpp"
#include "fft.hpp"
#include "formula.hpp"
#include "pitch.hpp"
#include <cstdint>
#include <memory>
#include <optional>
#include <vector>

namespace chroma {

/// How high the landscape is, 0 for black to 1 for white, for each pixel.
std::vector<float> heightsOf(const std::vector<uint8_t> &rgba, int w, int h);

/// One round of the path for each of its points, in a picture's pixels. A path that repeats gives
/// one repeat; one that never does, the round that comes nearest to where it began, closed; a
/// point that stands still, a circle. For the sixteen places on the path and halfway between them.
class Loops {
public:
  static constexpr int LENGTH = 2048;
  Loops(const Formula &x, const Formula &y, int w, int h);
  struct Place { float x, y; };
  /// The one nearest to `place`, which is 0 to 15.5 as pathPlace has it. With 17 to 31 points it is up to a quarter
  /// of a place beside the point's own; making them anew for each number would take a lock on the audio thread.
  const Place *of(double place) const { const auto half = static_cast<size_t>(2 * place + 0.5); return &places[(half / 2 + (half % 2 ? ScanFormula::POINTS : 0)) * LENGTH]; }
private:
  std::vector<Place> places;
};

/// How the path lies on the picture, and what the two dials say.
struct LoopView {
  double w = 0, h = 0, scale = 1, centreX = 0.5, centreY = 0.5, reach = 0.35, smooth = 0;
  /// A place on the path as the scan has it, before it is kept inside the picture.
  double x(double raw) const { return (raw - w / 2) * scale + w * centreX; }
  double y(double raw) const { return (raw - h / 2) * scale + h * centreY; }
  /// The place on the loop of a point that is at `at`.
  Loops::Place place(const Loops::Place &raw, const Loops::Place &at) const {
    return {static_cast<float>(std::clamp(at.x + reach * (x(raw.x) - at.x), 0.0, w - 1)), static_cast<float>(std::clamp(at.y + reach * (y(raw.y) - at.y), 0.0, h - 1))};
  }
};

class Landscape {
public:
  explicit Landscape(double rate);
  /// At the start of each block that lies on the BLOCK grid: a voice's table is made anew every
  /// EVERY blocks, or at once if it has none, or partials too high for its pitch. `at` is where each point is, `hz` the highest pitch its voice is going to.
  void look(Sample from, const float *heights, const Loops &loops, const LoopView &view, const Loops::Place *at, const double *hz, int voices);
  /// The voice's wave: silence until `look` has been called.
  void fill(int voice, float *out, const float *hz, int n);
  /// Nothing of the last picture or patch is left.
  void clear() { for (Voice &v : voices) v.made = false; }

private:
  static constexpr int SIZE = Loops::LENGTH, PARTIALS = 256;
  static constexpr int EVERY = 16; // blocks: 23 times a second
  struct Voice {
    std::vector<float> now, before, re, im; // re and im: the partials of the last loop
    int partials = 0, length = 1;  // of the table; samples that the fade takes
    int faded = 0;
    bool made = false;
    double phase = 0;
  };
  double rate;
  Fft fft;
  std::vector<Voice> voices;
  std::vector<float> re, im, spare;
  void survey(Voice &v, const float *heights, const Loops::Place *loop, const LoopView &view, const Loops::Place &at);
  void draw(Voice &v, double hz, double smooth, int fade);
};

} // namespace chroma
