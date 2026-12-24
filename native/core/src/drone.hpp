// The drone: src/audio/drone.ts, with droneEnvelope.ts and droneSaturation.ts. Four held
// voices, each with a sub-oscillator an octave down, sharing one LFO.
//
//   oscillator or Rack voice → lowpass → volume → ADSR → pan ─┐
//   sub-oscillator → its volume → the same ADSR ─┴→ shared gain (tremolo) → saturation → level
//   (the four effects of its own chain are between the shared gain and the saturation)
//   level → the Rack's echo and room, with a Rack voice → out;   level → reverb send → out
#pragma once
#include "convolver.hpp"
#include "dsp.hpp"
#include "effects.hpp"
#include "envelope.hpp"
#include "oversampler.hpp"
#include "rack_section.hpp"
#include "settings.hpp"
#include "wave.hpp"
#include <limits>
#include <memory>
#include <vector>

namespace chroma {

class Drone {
public:
  explicit Drone(std::shared_ptr<const EffectShare> share);
  /// Control thread: EffectChain::prepare, for the drone's effects.
  void prepare(const Settings &s) { effects.prepare(effectsOf(s)); }
  /// Has its effects start afresh, for a new patch and for Play.
  void renew() { effects.renew(); }
  /// The settings as they are at `now`, before each block. Only the drone's switch and the
  /// transport move its notes: they start as it turns on, and are held until it turns off.
  void set(const Settings &s, bool playing, Sample now);
  /// Adds to left and right. At most BLOCK samples. `scanning` is whether a scanner voice
  /// sounds, for Swell. The effects are worked out only while they can be `heard`: they go on
  /// after the drone is off, as an echo does, and until playback has faded out.
  void render(float *left, float *right, Sample from, int n, bool scanning, bool heard);

private:
  static constexpr int VOICES = 4;
  enum Target { CUTOFF, PAN, VOLUME, SPREAD, RESONANCE, TARGETS }; // the order of params.cpp's LFO_TARGETS
  /// How far the LFO moves a target, in its units. Each has its own, so that a new target starts
  /// from nothing while the last one's glides away.
  struct Swing {
    Glide depth;
    bool on = false;     // whether it is heard
    Sample until = NEVER; // where a depth that glides to nothing is nothing
  };
  static constexpr Sample NEVER = std::numeric_limits<Sample>::max();
  struct Voice {
    explicit Voice(double rate) : osc(rate), sub(rate), gate(rate) {}
    Oscillator osc, sub;
    Glide hz, cents, cutoff, q, volume, pan, subHz, subVolume;
    Gate gate; // the sub-oscillator's too
    Lowpass filter;
    float setHz = 0, setQ = 0, setPan = 2, leftGain = 0, rightGain = 0; // as last worked out
  };
  static EffectSettings effectsOf(const Settings &s) { return EffectSettings::from(s, CHROMA_DRONE_CHARACTER_EFFECT, CHROMA_DRONE_CHARACTER_PARAMS); }
  double rate;
  std::shared_ptr<const Waves> waves;
  std::vector<Voice> voices;
  Oscillator lfo;
  Glide lfoHz, aboveFloor, shared, level, send;
  Swing swings[TARGETS];
  Oversampler shapers[2]{Oversampler(2), Oversampler(2)};
  RackSection rack;
  EffectChain effects;
  EffectSettings chosen;
  bool affected = false; // whether any slot has an effect
  Convolver room;
  Settings heard; // what the last set() worked from
  bool set_ = false, open = false, playing = false, sends = false;
  double saturation = 0;
  int ringing = 0; // samples until the shapers' filters are empty

  void sound(int i, const float *const swing[TARGETS], float *left, float *right, Sample from, int n);
};

} // namespace chroma
