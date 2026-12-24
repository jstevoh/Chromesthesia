// The effects of the scanner, the drone and the sequencer: src/audio/effectChain.ts. A chain
// holds four slots; each bus has a chain of its own.
//
//   in → character → movement → diffusion → texture → trim
//
// Every effect is made with the chain, on the control thread, so that changing one takes no
// memory. effects.cpp has the effects themselves.
#pragma once
#include "dsp.hpp"
#include "settings.hpp"
#include "wave.hpp"
#include <memory>
#include <vector>

namespace chroma {

enum EffectSlot { CHARACTER, MOVEMENT, DIFFUSION, TEXTURE, EFFECT_SLOTS };
constexpr int EFFECTS = 7; // in each slot, in the order of src/lib/choices.ts; 0 is none
constexpr int SLIDERS = 5; // the most an effect has

/// A slider's name in a saved patch, and where it is when a patch doesn't say.
struct EffectSlider { const char *key; double usual; };
/// Null for a slot, an effect or a slider there isn't.
const char *effectName(int slot, int effect);
const EffectSlider *effectSlider(int slot, int effect, int nth);

/// What a chain is to play: the effect in each slot and its sliders, 0 to 1, in their order.
struct EffectSettings {
  struct Slot {
    int effect = 0;
    double sliders[SLIDERS]{};
    bool operator==(const Slot &) const = default;
  } slots[EFFECT_SLOTS];
  /// From the engine's parameters: four that choose the effects, and four that hold the sliders.
  static EffectSettings from(const Settings &s, int firstEffect, int firstParams) {
    EffectSettings e;
    for (int k = 0; k < EFFECT_SLOTS; k++) {
      e.slots[k].effect = s.choice(firstEffect + k);
      for (int n = 0; n < SLIDERS; n++) e.slots[k].sliders[n] = s.get(firstParams + k, n);
    }
    return e;
  }
};

class Effect;
class Reverb;
class Workshop;

/// What the chains of an engine have in common.
struct EffectShare {
  /// Without a thread, a reverb whose sliders move waits for prepare(): for checks, which can't
  /// have it come at a moment of its own choosing.
  EffectShare(double rate, std::shared_ptr<const Waves> waves, bool thread = true);
  double rate;
  std::shared_ptr<const Waves> waves;
  std::vector<float> noise; // two seconds of it, for hiss and static, the same every time
  std::shared_ptr<Workshop> workshop;
};

class EffectChain {
public:
  explicit EffectChain(std::shared_ptr<const EffectShare> share);
  ~EffectChain();
  /// Control thread, before these settings reach set() with a new patch or with Play: makes the
  /// reverb they need, if any, so that it is there from the first sample. It takes a few
  /// milliseconds. A reverb nobody prepared comes a moment later, from a thread of its own.
  void prepare(const EffectSettings &settings);

  // ---------- The audio thread ----------
  /// Moves an effect that is there already to its new sliders, and starts one that isn't afresh.
  /// Call it before each render: it is quick when nothing has changed.
  void set(const EffectSettings &settings, Sample now);
  /// Has the next set() start every effect afresh, so that nothing of the last patch rings on.
  void renew();
  /// The level after the effects: at once, or gliding there.
  void jumpTrim(double gain) { trim = Glide(gain); }
  void setTrim(double gain, Sample now) { trim.to(gain, static_cast<double>(now), 0.05 * rate); }
  /// Whether a voice sounds: Swell rises while one does.
  void setSounding(bool on) { sounding = on; }
  /// In place, at most BLOCK samples, none of them past a multiple of BLOCK.
  void render(float *left, float *right, Sample from, int n);

private:
  struct Slot { std::unique_ptr<Effect> effects[EFFECTS]; EffectSettings::Slot now; bool fresh = true; };
  std::shared_ptr<const EffectShare> share;
  double rate;
  std::unique_ptr<Reverb> reverb; // Space's or Reverse's: only one can play
  Slot slots[EFFECT_SLOTS];
  Glide trim{1};
  bool sounding = false;
};

} // namespace chroma
