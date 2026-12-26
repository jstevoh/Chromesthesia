// Sound from outside, played beside the engine's own: a video's (src/audio/videoSound.ts). The
// system hands it over in pieces, on a thread of its own and ahead of time; the engine plays each
// sample when it is due.
#pragma once
#include "dsp.hpp"
#include "handoff.hpp"
#include <atomic>
#include <memory>
#include <vector>

namespace chroma {

/// What was handed over last, a few seconds of it, and when it is due. One thread writes, the audio thread reads.
class Input {
public:
  /// Takes memory.
  Input(double rate, double engineRate);
  /// The next samples; the last of them is due in `ahead` seconds. `fresh` says that they don't follow
  /// the ones before, as when a video goes round.
  void write(const float *left, const float *right, int n, double ahead, bool fresh);

private:
  friend class InputPlayer;
  /// Where the sound was when the last piece came, counted in samples of it.
  struct Told { int64_t end = 0, from = 0; Sample heard = 0; double ahead = 0; uint32_t edition = 0; };
  /// False while a piece is being written: the last one told still holds.
  bool read(Told &told) const;
  /// The sound at a place that may fall between two samples.
  void at(double place, float &left, float &right) const;

  static constexpr int PHASES = 512;
  double rate, step;          // samples of it for each of the engine's
  int64_t size;               // a power of two
  int half = 0;               // samples on either side that one of the engine's is made of; 0 at the engine's own rate
  std::vector<float> kernel;  // 2 * half for each phase, and one phase more
  std::unique_ptr<std::atomic<float>[]> samples; // left and right in turn
  std::atomic<uint32_t> edition{0}; // odd while a piece is written
  std::atomic<int64_t> end{0}, from{0};
  std::atomic<Sample> toldAt{0};
  std::atomic<double> toldAhead{0};
  std::atomic<Sample> heard{0}; // the engine's samples since it was plugged in, but for those while it was stopped
};

/// The audio thread's side. It starts, stops and moves to another place without a click.
class InputPlayer {
public:
  explicit InputPlayer(double rate) : rate(rate), direct(0), through(0) {}
  /// Any thread but the audio one, one at a time. Null for none.
  void plug(std::shared_ptr<Input> input) { next.give(std::move(input)); }

  // ---------- The audio thread ----------
  /// How loud it is, and whether it goes through the scanner's effects, whose trim is undone: that is for the patch's notes.
  void setLevel(double level, bool effects, double trim, Sample now);
  /// The next samples, at most to the end of a block. False when there is nothing to hear.
  bool render(Sample now, int n, bool playing);
  /// Adds them to what goes into the scanner's effects, and to what goes into the master bus.
  void addToEffects(float *left, float *right, int n) const { add(left, right, toEffects, n); }
  void addToMaster(float *left, float *right, int n) const { add(left, right, toMaster, n); }

private:
  struct Voice { double at = 0; bool on = false; };
  double rate;
  Handoff<std::shared_ptr<Input>> next;
  std::shared_ptr<Input> input;
  Input::Told told;
  Voice now, then;   // over a block, the one fades into the other
  bool fades = false;
  double off = 0;    // samples it is early, on the average of the last pieces
  double cushion = 0; // seconds it is held back, because pieces came too late
  bool ranOut = false;
  int64_t ranOutIn = 0; // the start of the stretch it ran out in
  double isLevel = 0, isTrim = 1; // as last set
  bool isThrough = false;
  Glide direct, through;
  float sound[2][BLOCK]{}, toMaster[BLOCK]{}, toEffects[BLOCK]{};

  void decide(bool playing);
  void add(float *left, float *right, const float *gain, int n) const {
    for (int k = 0; k < n; k++) { left[k] += sound[0][k] * gain[k]; right[k] += sound[1][k] * gain[k]; }
  }
};

} // namespace chroma
