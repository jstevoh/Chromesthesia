// Colour to pitch: src/lib/perceptual.ts, src/mapping/wheels.ts, src/voices/voices.ts and the
// loudness part of src/audio/headroom.ts. The reasons are written there; the numbers here are
// the same. check:native-sound holds the two together.
#pragma once
#include <optional>

namespace chroma {

/// The most voices there can be: the size of anything that has one for each.
constexpr int MAX_VOICES = 32;
/// The web's most, and how many a patch has settings and places on its path for. With as many
/// or more, voices share the patch's register; fewer have one each.
constexpr int FULL = 16;
/// Whose settings of the patch's sixteen voice `voice` plays by. More voices share them out in order.
constexpr int settingsOf(int voice, int count) { return count > FULL ? voice * FULL / count : voice; }
/// The place on the path that voice `voice` follows, of its sixteen. More voices go between those.
double pathPlace(int voice, int count);

enum class PitchMode { octaves, linear, picture };
enum class HueWheel { even, newton, scriabin, harbisson };
enum class ColourMode { oklab, hsl };
enum Trait { BRIGHTNESS, HUE, SATURATION, LIGHTNESS, X, Y, HEIGHT, EDGES, ROUGHNESS, AREA, TRAITS };

struct Scale { const char *name; int count; int notes[12]; };
constexpr int SCALE_COUNT = 13;
extern const Scale SCALES[SCALE_COUNT];
/// The nearest note of a scale on `root`.
double quantize(double hz, const Scale &scale, int root);

struct Colour { double brightness, hue, saturation, lightness; bool hasHue; };
Colour readColour(double r, double g, double b, ColourMode mode, std::optional<double> previousHue);
double hslHue(double r, double g, double b);
struct Lab { double L, a, b; };
Lab oklab(double r, double g, double b);

struct PitchAsk {
  PitchMode mode; HueWheel wheel; ColourMode colours;
  int voice, count;
  double baseFreq, freqRange, freqMod, semis;
  double trait; bool traitIsHue, hasHue;
  int root;
  std::optional<double> previousOffset;
};
struct Pitch { double hz; std::optional<double> offset; };
Pitch pitchOf(const PitchAsk &ask);

/// Cents that keep voices on one note from cancelling each other, in picture mode.
double unisonCents(int voice, int count);
/// Octaves on a voice's filter: with fewer voices each has a tone of its own.
double filterOctaves(int voice, int count);
/// The Rack voice that plays point `voice`. 12 to 15, and 28 to 31, play the bass: they go to the
/// lowest voices. Those past `count` get the ones left over, to be let go.
int rackVoiceOf(int voice, int count);

double loudnessWeight(double hz, double amount);
double voiceCountGain(int sounding, bool autoLevel);
double fixedLevelLift(int count);

} // namespace chroma
