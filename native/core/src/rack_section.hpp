// Rack voices in a section with four oscillators, the drone or the sequencer:
// src/rack/section.ts and bank.ts. A voice whose wave is a Rack instrument plays it in its
// oscillator's place, before the section's own volume, envelope, filter and pan, and the
// Rack's echo and reverb come after the section's effects. For each stretch of samples:
//
//   set(...)                              whenever the settings may have changed
//   voices(from, n)                       once
//   sound(i)                              voice i of the Rack, and oscillator(i) its oscillator's gain
//   space(left, right, from, n)           after the effects
//
// As in rack.hpp, a stretch lies within one BLOCK, and how it is cut never changes the sound.
#pragma once
#include "rack_cables.hpp"
#include "rack_settings.hpp"
#include "rack_space.hpp"
#include "rack_voice.hpp"
#include "settings.hpp"

namespace chroma {

/// What a section's panel sets, as the web starts the drone and the sequencer. `attack`,
/// `level`, `strum` and the instrument itself mean nothing here.
inline RackSettings droneDials() {
  RackSettings s;
  s.timbre = 0.35; s.tone = 0.5; s.decay = 0.7; s.hold = 1; s.body = 0.5; s.drift = 0.6;
  s.space = 0.45; s.size = 0.75; s.shimmer = 0.1; s.echo = 0; s.echoTime = 0.5; s.echoFeedback = 0.4;
  return s;
}
inline RackSettings sequencerDials() {
  RackSettings s;
  s.timbre = 0.4; s.tone = 0.55; s.decay = 0.5; s.hold = 0; s.body = 0.3; s.drift = 0.3;
  s.space = 0.3; s.size = 0.55; s.shimmer = 0; s.echo = 0.25; s.echoTime = 0.36; s.echoFeedback = 0.4;
  return s;
}

/// A section's dials from the engine's parameters, which stand in one order for the drone and the
/// sequencer, from the timbre to the cables' amounts.
RackSettings sectionDials(const Settings &s, int first);
/// The first Rack instrument among the waves of those voices (params.cpp's HELD_WAVE_NAMES), which
/// has them in RackModel's order.
constexpr int FIRST_RACK_WAVE = 9;
constexpr RackModel heldModel(int wave) { return wave < FIRST_RACK_WAVE ? RackModel::none : static_cast<RackModel>(wave - FIRST_RACK_WAVE); }

/// Four Rack voices, each with an output of its own.
class RackBank {
public:
  static constexpr int VOICES = 4;
  using Models = std::array<RackModel, VOICES>;
  explicit RackBank(double rate);
  /// `none` is silent. A voice that changes as it sounds fades out first, over
  /// HANDOVER, and its notes wait for that.
  void set(const Models &models, const RackSettings &dials);
  /// A strike takes its voice over: what an earlier note still had to come is dropped.
  void push(const RackEvent &e);
  /// The drone's LFO on the voices' pitch: its speed, and its swing in cents.
  void bend(double hz, double cents) { lfoHz = hz; lfoCents = cents; }
  void release();
  void process(float *const out[VOICES], Sample from, int n);
private:
  double rate;
  std::vector<RackVoice> voices;
  Models models, asked; // what each voice plays, and what it was last told: they differ while it fades
  std::array<RackSettings, VOICES> settings{}, next{}, now{};
  RackEvents<256> events;
  // Each voice's level in a handover, in samples of it: full outside one. And the notes that wait for its end.
  int full;
  std::array<int, VOICES> share;
  std::array<RackEvents<16>, VOICES> waiting;
  Patchbay bay;
  double lfoHz = 0, lfoCents = 0, phase = 0, swing = 0;
  bool leaving(size_t k) const { return asked[k] != models[k]; }
  void handOver(size_t k);
  void play(size_t k);
  void apply(const RackEvent &e);
};

class RackSection {
public:
  static constexpr int VOICES = RackBank::VOICES;
  using Models = RackBank::Models;
  explicit RackSection(double rate);

  /// Which instrument each voice plays, `none` for its oscillator, and their dials.
  void set(const Models &models, const RackSettings &dials, Sample now);
  void bend(double hz, double cents) { bank.bend(hz, cents); }
  /// The drone's note: held while `open`, then let go once its release, `after` seconds, is over.
  void hold(int i, bool open, double hz, Sample now, double after = 0);
  /// The sequencer's note, from sample `at` for `length` seconds. A louder step also opens the voice more.
  void step(int i, double at, double hz, double volume, double length);
  /// Lets every note go.
  void release() { bank.release(); }

  void voices(Sample from, int n);
  /// Voice `i` of the Rack over the samples last asked for, silent while its oscillator plays.
  const float *sound(int i) const { return sounds[static_cast<size_t>(i)].data(); }
  /// The gain of voice `i`'s oscillator over the same samples.
  const float *oscillator(int i) const { return gains[static_cast<size_t>(i)].data(); }
  void space(float *left, float *right, Sample from, int n);

private:
  using Block = std::array<float, BLOCK>;
  double rate;
  RackBank bank;
  RackSpace room;
  Patchbay bay;
  RackSettings dials, roomNow;
  Models models;
  struct Held { double hz = 0; bool open = false; } held[VOICES];
  std::vector<Glide> oscillators, racks;
  Glide dry{1}, wet{0};
  std::array<Block, VOICES> sounds{}, gains{};
  bool on = false;
  void start(int i, Sample now);
};

} // namespace chroma
