// The drone sequencer: src/audio/sequencer.ts, with src/lib/stepScheduler.ts and stepEnvelope.ts.
// Sixteen steps in each of four voices, on the audio clock.
//
//   four of: oscillator → lowpass, or a Rack voice → step envelope → pan
//   → level → its effects → the Rack's echo and room, with a Rack voice → out
#pragma once
#include "effects.hpp"
#include "noise.hpp"
#include "rack_section.hpp"
#include "step_envelope.hpp"
#include <optional>
#include <span>

namespace chroma {

class Sequencer {
public:
  explicit Sequencer(std::shared_ptr<const EffectShare> share);
  /// Control thread: EffectChain::prepare, for its effects.
  void prepare(const Settings &s) { effects.prepare(effectsOf(s)); }
  /// Has its effects start afresh, for a new patch and for Play.
  void renew() { effects.renew(); }

  /// A step and the sample it is to be played at, from whoever has the beat.
  struct Lead { double at; int step; };
  /// The settings as they are at `now`, before each block and at each step: plays the step that is
  /// due. Started while synced, it begins on `join`, the scanner's next step, if there is one.
  /// With a `lead`, that is its next step.
  void set(const Settings &s, bool playing, std::optional<double> join, Sample now, std::optional<Lead> lead = {});
  /// Plays one step at once, whether it is on or not.
  void tap(const Settings &s, int voice, int step, Sample now) { play(s, voice, step, static_cast<double>(now)); }

  bool running() const { return runs; }
  /// Whether the last set() played a step, and when that was to be, in samples.
  bool stepped() const { return due; }
  double steppedAt() const { return at; }
  /// When the next step is, and the sample nearest to it, where set() has to be called.
  double next() const { return nextAt; }
  Sample wake() const { return static_cast<Sample>(std::floor(nextAt + 0.5)); }
  /// The step played last, or -1.
  int step() const { return last; }

  /// What Generative mode did to the step just played, from the next round on: for whoever keeps the settings.
  struct Change { int id, index; double was, value; };
  std::span<const Change> changes() const { return {changed, static_cast<size_t>(changeCount)}; }

  /// Adds to left and right. At most BLOCK samples, and none past wake(). `scanning` and `heard`
  /// are as in drone.hpp.
  void render(float *left, float *right, Sample from, int n, bool scanning, bool heard);

private:
  static constexpr int VOICES = 4, STEPS = CHROMA_STEPS;
  struct Voice {
    Voice(double rate, int i, const Wave *wave);
    Oscillator osc;
    // The pitch and wave until sample `turns`, and from it on.
    float hz = 440, nextHz = 440;
    const Wave *nextWave;
    Sample turns = 0;
    float leftGain, rightGain;
    Lowpass filter;
    StepEnvelope envelope;
    void turn() { osc.set(nextWave); hz = nextHz; }
  };
  static EffectSettings effectsOf(const Settings &s) { return EffectSettings::from(s, CHROMA_SEQ_CHARACTER_EFFECT, CHROMA_SEQ_CHARACTER_PARAMS); }
  double rate;
  std::shared_ptr<const Waves> waves;
  std::vector<Voice> voices;
  RackSection rack;
  EffectChain effects;
  EffectSettings chosen;
  Glide level;
  Noise dice;
  Change changed[VOICES]{};
  int changeCount = 0, last = -1;
  double heardLevel = -1, at = 0, nextAt = 0;
  bool runs = false, played = false, due = false;

  double roll() { return (dice.next() + 1) / 2; }
  void play(const Settings &s, int voice, int step, double when);
  void mutate(const Settings &s, int step);
};

} // namespace chroma
