// Score mode (PLAN.md 14j): the picture is a score, read from one side to the other. Its rows are
// pitches, high at the top, each a sine as loud as the row is bright where the playhead is. After
// Murzin's ANS synthesizer and Meijer's vOICe. The app's own: the web has no such mode.
//
//   up to 256 sines, one for each row or each note of the scale → level → pan with the playhead
#pragma once
#include "dsp.hpp"
#include "settings.hpp"

namespace chroma {

/// The picture as it is given to the engine: RGBA, rows from the top.
struct Sheet { const uint8_t *rgba; int w, h; };

class Score {
public:
  static constexpr int ROWS[] = {64, 128, 256}, MAX_ROWS = 256, PEAKS = 8;
  explicit Score(double rate);
  /// From the start of the picture, or from where it would be after `seconds`.
  void start(double seconds = 0);
  /// Fades out, as the points do when they stop.
  void stop() { reading = false; }
  bool sounding() const { return heard; }
  /// Adds to left and right. The samples must lie within one BLOCK, counted from the start.
  void render(float *left, float *right, const Settings &s, const Sheet &sheet, Sample from, int n);

  /// Where it reads, 0 to 1 across the picture.
  double playhead() const { return at; }
  struct Peak { double y, hz; };
  /// The loudest rows that stand apart from each other, for the screen. Returns how many.
  int peaks(Peak out[PEAKS]) const;

  /// How long the playhead takes from one side to the other. On the beat it is the nearest 1, 2,
  /// 4, 8... beats.
  static double seconds(const Settings &s);

private:
  static constexpr int LANES = 8;
  struct Tuning { // what the pitches hang on
    int rows = 0, scale = 0, root = 0; double low = 0, octaves = 0, contour = 0; bool locked = false;
    bool operator==(const Tuning &) const = default;
  };
  double rate;
  Tuning tuning;
  int sines = 0;              // in use; the ones over it fade
  int sineOf[MAX_ROWS]{};     // which sine a row plays, rows from the top
  int brightest[MAX_ROWS]{};  // the row a sine is played by, for the screen
  double aim[MAX_ROWS]{}, hz[MAX_ROWS]{}, turn[MAX_ROWS]{}, weight[MAX_ROWS]{}; // turn: the phase, 0 to 1
  double stepped[MAX_ROWS]{}; // the pitch that stepRe and stepIm are for
  alignas(32) float level[MAX_ROWS]{}, slope[MAX_ROWS]{}, re[MAX_ROWS]{}, im[MAX_ROWS]{}, stepRe[MAX_ROWS]{}, stepIm[MAX_ROWS]{};
  double held[MAX_ROWS]{};    // each sine's level at the end of this block
  int busy = 0;               // sines worked out in this block, a multiple of LANES
  double since = 0;           // how long it is to have read already as it starts
  double at = 0, way = 1;     // the playhead, and which way it goes when it turns at the sides
  double gain = 0, side[2]{};
  float now[2]{}, rise[2]{};  // the gain of each side, and what it moves by each sample
  bool reading = false, heard = false;
  void tune(const Settings &s);
  void read(const Settings &s, const Sheet &sheet, double to[MAX_ROWS]);
  void plan(const Settings &s, const Sheet &sheet);
};

} // namespace chroma
