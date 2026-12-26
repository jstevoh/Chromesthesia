#include "settings.hpp"
#include "effects.hpp"
#include "pitch.hpp"
#include <algorithm>
#include <cstring>

namespace chroma {
namespace {
// In the order of the choices' numbers, which saved songs hold: add at the end only.
constexpr const char *PITCH_MODES[] = {"octaves", "linear", "picture"};
constexpr const char *HUE_WHEELS[] = {"even", "newton", "scriabin", "harbisson"};
constexpr const char *COLOUR_MODES[] = {"oklab", "hsl"};
constexpr const char *VOICE_COUNT_NAMES[] = {"4", "8", "16"};
constexpr const char *WAVE_NAMES[] = {"auto", "sine", "triangle", "square", "sawtooth", "Organ", "Brass", "Strings", "Electric Piano"};
constexpr const char *HELD_WAVE_NAMES[] = {"auto", "sine", "triangle", "square", "sawtooth", "Organ", "Brass", "Strings", "Electric Piano", "fold", "ladder", "string", "bell"}; // the drone's and its sequencer's
constexpr const char *LFO_TARGETS[] = {"cutoff", "pan", "volume", "spread", "resonance"};
constexpr const char *TRAIT_NAMES[] = {"brightness", "hue", "saturation", "lightness", "x", "y", "height", "edges", "texture", "size"};
constexpr const char *RACK_NAMES[] = {"none", "fold", "ladder", "string", "bell"}; // none: the oscillators, or no bed
constexpr const char *CABLE_FROM_NAMES[] = {"light", "slow", "steps", "note"};
constexpr const char *CABLE_TO_NAMES[] = {"timbre", "tone", "decay", "body", "hold", "space", "shimmer", "echo"};
constexpr const char *SOUND_MODES[] = {"points", "landscape", "score", "colour"}; // what makes the scanner's sound: the app's own
constexpr const char *SCORE_ROWS_NAMES[] = {"64", "128", "256"};
constexpr const char *SCORE_DIRECTIONS[] = {"right", "left", "both"};
template <int N> const char *nthOf(const char *const (&names)[N], int n) { return n >= 0 && n < N ? names[n] : nullptr; }

const char *choice(int id, int n) {
  switch (id) {
    case CHROMA_PITCH_MODE: return nthOf(PITCH_MODES, n);
    case CHROMA_HUE_WHEEL: return nthOf(HUE_WHEELS, n);
    case CHROMA_COLOUR_MODE: return nthOf(COLOUR_MODES, n);
    case CHROMA_VOICE_COUNT: return nthOf(VOICE_COUNT_NAMES, n);
    case CHROMA_SOUND_MODE: return nthOf(SOUND_MODES, n);
    case CHROMA_VOICE_WAVE: return nthOf(WAVE_NAMES, n);
    case CHROMA_DRONE_WAVE: case CHROMA_SEQ_WAVE: return nthOf(HELD_WAVE_NAMES, n);
    case CHROMA_DRONE_LFO_TARGET: return nthOf(LFO_TARGETS, n);
    case CHROMA_SCORE_ROWS: return nthOf(SCORE_ROWS_NAMES, n);
    case CHROMA_SCORE_DIRECTION: return nthOf(SCORE_DIRECTIONS, n);
    case CHROMA_SCALE: return n >= 0 && n < SCALE_COUNT ? SCALES[n].name : nullptr;
    case CHROMA_RACK_MODEL: case CHROMA_RACK_BED: return nthOf(RACK_NAMES, n);
    case CHROMA_RACK_CABLE_FROM: case CHROMA_DRONE_RACK_CABLE_FROM: case CHROMA_SEQ_RACK_CABLE_FROM: return nthOf(CABLE_FROM_NAMES, n);
    case CHROMA_RACK_CABLE_TO: case CHROMA_DRONE_RACK_CABLE_TO: case CHROMA_SEQ_RACK_CABLE_TO: return nthOf(CABLE_TO_NAMES, n);
    case CHROMA_CHARACTER_EFFECT: case CHROMA_MOVEMENT_EFFECT: case CHROMA_DIFFUSION_EFFECT: case CHROMA_TEXTURE_EFFECT:
      return effectName(id - CHROMA_CHARACTER_EFFECT, n);
    case CHROMA_DRONE_CHARACTER_EFFECT: case CHROMA_DRONE_MOVEMENT_EFFECT: case CHROMA_DRONE_DIFFUSION_EFFECT: case CHROMA_DRONE_TEXTURE_EFFECT:
      return effectName(id - CHROMA_DRONE_CHARACTER_EFFECT, n);
    case CHROMA_SEQ_CHARACTER_EFFECT: case CHROMA_SEQ_MOVEMENT_EFFECT: case CHROMA_SEQ_DIFFUSION_EFFECT: case CHROMA_SEQ_TEXTURE_EFFECT:
      return effectName(id - CHROMA_SEQ_CHARACTER_EFFECT, n);
    default: return id >= CHROMA_MAP_FREQUENCY && id <= CHROMA_MAP_RELEASE ? nthOf(TRAIT_NAMES, n) : nullptr;
  }
}
constexpr bool isSwitch(int id) {
  switch (id) {
    case CHROMA_PLAY_ON_MOTION: case CHROMA_SCALE_LOCKED: case CHROMA_SCAN_SPEED_SYNCED: case CHROMA_PLAY_ON_CHANGE: case CHROMA_SYNTH_ENABLED: case CHROMA_AUTO_LEVEL:
    case CHROMA_SEQUENCER_ENABLED: case CHROMA_EVOLVING: case CHROMA_VOICE_ON: case CHROMA_FEW_VOICE_ON: case CHROMA_ROOT_NOTE:
    case CHROMA_PITCH_MODE: case CHROMA_HUE_WHEEL: case CHROMA_COLOUR_MODE: case CHROMA_VOICE_COUNT: case CHROMA_VOICE_WAVE: case CHROMA_SCALE:
    case CHROMA_RACK_MODEL: case CHROMA_RACK_BED: case CHROMA_RACK_CABLE_FROM: case CHROMA_RACK_CABLE_TO:
    case CHROMA_CHARACTER_EFFECT: case CHROMA_MOVEMENT_EFFECT: case CHROMA_DIFFUSION_EFFECT: case CHROMA_TEXTURE_EFFECT:
    case CHROMA_DRONE_CHARACTER_EFFECT: case CHROMA_DRONE_MOVEMENT_EFFECT: case CHROMA_DRONE_DIFFUSION_EFFECT: case CHROMA_DRONE_TEXTURE_EFFECT:
    case CHROMA_DRONE_ENABLED: case CHROMA_DRONE_LFO_TARGET: case CHROMA_DRONE_WAVE: case CHROMA_DRONE_RACK_CABLE_FROM: case CHROMA_DRONE_RACK_CABLE_TO:
    case CHROMA_SOUND_MODE: case CHROMA_SCORE_ROWS: case CHROMA_SCORE_SYNCED: case CHROMA_SCORE_DIRECTION: case CHROMA_COLOUR_COUNT: case CHROMA_COLOUR_ON:
    case CHROMA_SEQ_CHARACTER_EFFECT: case CHROMA_SEQ_MOVEMENT_EFFECT: case CHROMA_SEQ_DIFFUSION_EFFECT: case CHROMA_SEQ_TEXTURE_EFFECT:
    case CHROMA_SEQ_ENABLED: case CHROMA_SEQ_LINKED: case CHROMA_SEQ_SYNCED: case CHROMA_SEQ_GENERATIVE: case CHROMA_SEQ_STEP_ON:
    case CHROMA_SEQ_WAVE: case CHROMA_SEQ_RACK_CABLE_FROM: case CHROMA_SEQ_RACK_CABLE_TO:
      return true;
    default: return id >= CHROMA_MAP_FREQUENCY && id <= CHROMA_MAP_RELEASE;
  }
}
constexpr bool idsRunOn() {
  int next = 0;
  bool ok = true;
#define CHROMA_CHECK(id, NAME, key, count, min, max, usual) ok = ok && id == next++;
  CHROMA_PARAMS(CHROMA_CHECK)
#undef CHROMA_CHECK
  return ok;
}
static_assert(idsRunOn(), "a parameter's id has moved, or one is missing");
} // namespace

const ChromaParamInfo INFO[PARAMS] = {
#define CHROMA_INFO(id, NAME, key, count, min, max, usual) {id, key, count, min, max, usual, isSwitch(id)},
  CHROMA_PARAMS(CHROMA_INFO)
#undef CHROMA_INFO
};
namespace {
struct Places { int at[PARAMS + 1]; };
constexpr Places places() {
  Places p{};
#define CHROMA_PLACE(id, NAME, key, count, min, max, usual) p.at[id + 1] = p.at[id] + count;
  CHROMA_PARAMS(CHROMA_PLACE)
#undef CHROMA_PLACE
  return p;
}
constexpr Places PLACES = places();
} // namespace
#define CHROMA_FIRST(id, NAME, key, count, min, max, usual) PLACES.at[id],
constexpr int FIRST[PARAMS + 1] = {CHROMA_PARAMS(CHROMA_FIRST) PLACES.at[PARAMS]};
#undef CHROMA_FIRST

} // namespace chroma

extern "C" int chroma_param_count(void) { return chroma::PARAMS; }
extern "C" ChromaParamInfo chroma_param_info(int nth) { return chroma::INFO[nth < 0 || nth >= chroma::PARAMS ? 0 : nth]; }
extern "C" const char *chroma_param_choice(int id, int nth) { return chroma::choice(id, nth); }
extern "C" int chroma_scale_notes(int nth, int notes[12]) {
  const chroma::Scale &scale = chroma::SCALES[std::clamp(nth, 0, chroma::SCALE_COUNT - 1)];
  std::copy_n(scale.notes, scale.count, notes);
  return scale.count;
}
extern "C" const char *chroma_effect_slider(int params, int effect, int nth, double *usual) {
  const int first = params < CHROMA_DRONE_CHARACTER_PARAMS ? CHROMA_CHARACTER_PARAMS : params < CHROMA_SEQ_CHARACTER_PARAMS ? CHROMA_DRONE_CHARACTER_PARAMS : CHROMA_SEQ_CHARACTER_PARAMS;
  const chroma::EffectSlider *slider = chroma::effectSlider(params - first, effect, nth);
  if (slider && usual) *usual = slider->usual;
  return slider ? slider->key : nullptr;
}
