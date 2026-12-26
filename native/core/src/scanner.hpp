// The scanner's voices, sixteen on the web and up to 32 here: src/audio/scanner.ts. The engine reads the picture; `scan`
// turns what it read into pitches, gates and levels, and `render` plays them.
//
//   for each: oscillator, or in landscape mode the picture → lowpass → the picture's level → gate → pan
//   → level for the voices sounding → muted while the Rack plays ─┬→ volume
//                                                        the Rack ─┘
#pragma once
#include "colours.hpp"
#include "dsp.hpp"
#include "envelope.hpp"
#include "landscape.hpp"
#include "motion.hpp"
#include "pitch.hpp"
#include "rack.hpp"
#include "settings.hpp"
#include "surface.hpp"
#include "wave.hpp"
#include <memory>
#include <optional>
#include <vector>

namespace chroma {

/// The colour under a scan point, 0 to 255 a channel, its place in the picture, 0 to 1, and what is around it.
struct Reading { double r, g, b, x, y; Surface around = {}; Motion::At moved = {}; };
/// What a voice plays: its pitch, and the hue and brightness it read.
struct Note { double hz, hue, brightness; };
/// What a scan did to a voice's gate, for MIDI: when, in samples, at which pitch and at the
/// picture's level. `strike` says whether a note began, where the voice decides that itself.
struct GateMove { double at; bool on = false; double hz = 0, level = 0; std::optional<bool> strike{}; };

/// Play on change (src/voices/onChange.ts).
class ChangeGate {
public:
  bool strikes(int i, double at, const Reading &c, double amount) const;
  void strike(int i, double at, const Reading &c, double hz, double hold);
  bool holds(int i, double at) const { return heard[i] && at < heard[i]->until; }
  std::optional<double> pitch(int i) const { return heard[i] ? std::optional(heard[i]->hz) : std::nullopt; }
  void forget() { for (auto &h : heard) h.reset(); }
  void forget(int i) { heard[i].reset(); }
private:
  struct Heard { Reading colour; double at, until, hz; };
  std::optional<Heard> heard[MAX_VOICES];
};

class Scanner {
public:
  /// Whether any voice plays by a reading's `around`; otherwise nobody has to look.
  static bool hearsSurface(const Settings &s);
  Scanner(double rate, std::shared_ptr<const Waves> waves);
  /// One scan at `now`, in samples; the next block rendered is the first to hear it. A step's notes fall on it exactly; between
  /// steps the gates move 10 ms later, as the web's do. `onMotion`: notes come from what moves, not from the light.
  void scan(const std::optional<Reading> readings[MAX_VOICES], const Settings &s, double now, bool step, bool onMotion, std::optional<Note> notes[MAX_VOICES], std::optional<GateMove> gates[MAX_VOICES], const Palettes &palettes);
  void setVolume(double volume, Sample now);
  /// Closes every gate and fades out.
  void stop(Sample now);
  /// Closes every gate as if the picture had gone dark: each note has its own release.
  void letGo(Sample now);
  /// Nothing of the last patch's pitches and hues carries over.
  void renew();
  int sounding() const;
  /// Whether the picture is the voices' wave, or still fades. Then `see` it at the start of every block on the BLOCK grid, before `render`.
  bool usesLandscape(const Settings &s) const { return s.mode() == SoundMode::landscape || !landscapeShare.still() || landscapeShare.now() > 0; }
  void see(Sample from, const float *heights, const Loops &loops, const LoopView &view, const Loops::Place *at);
  /// Adds to left and right. The samples must lie within one BLOCK, counted from the start.
  void render(float *left, float *right, const Settings &s, Sample from, int n);

private:
  struct Voice {
    explicit Voice(double rate) : osc(rate), hz(440), cutoff(350), q(1), pan(0), level(0), gate(rate), tones{Tone(rate), Tone(rate)} {}
    Oscillator osc;
    Glide hz, cutoff, q, pan, level;
    Gate gate;
    Lowpass filter;
    float setHz = 0, setQ = 0, setPan = 2, leftGain = 0, rightGain = 0; // as last worked out
    double release = 0.8; // s, of the note it plays
    bool on = false, heard = false;
    bool idle = false; // past the web's sixteen, unused and silent: not worked out
    std::optional<double> hue, offset;
    // Colour as an instrument: the voice's tone, and the sound it had, on its way out.
    Tone tones[2];
    int tone = 0;                 // which of the two plays
    int colour = -1;              // which of the picture's colours it plays; -1: its own wave
    double since = 0;             // when it took it
    int fading = 0;               // samples left of the last sound
    bool lastWasTone = false;
    float lastHz = 440;
    bool isTone() const { return colour >= 0; }
  };
  double rate;
  std::shared_ptr<const Waves> waves;
  std::vector<Voice> voices;
  ChangeGate changes;
  MotionGate motions[MAX_VOICES];
  Glide bus, volume;
  Rack rack;
  Landscape landscape;
  Glide landscapeShare; // of the voices' wave, 0 or 1 but for a moment
  double busLevel = 0, landscapeWanted = 0;
  bool mixes = false, seen = false; // both waves are heard; the picture's is
  int count = FULL;
  /// Gives a voice another sound, at a pitch of its own, while the last one fades.
  void change(Voice &v, int colour, const Partials *tone, double hz, double now);
  void source(Voice &v, float *out, const float *hz, Sample from, int n);
  void renderOscillators(float *left, float *right, Sample from, int n);
};

} // namespace chroma
