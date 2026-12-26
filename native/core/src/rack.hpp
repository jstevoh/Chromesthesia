// The Rack: src/rack/rack.ts, striker.ts and engine.ts. Modular-style voices, as many as the scanner has, that take
// the scanner's oscillators' place when a patch asks for them, and the space they share.
//
// Sound is worked out in blocks of BLOCK samples counted from the engine's start, in as many
// pieces as the caller likes: the pieces never change it.
#pragma once
#include "rack_cables.hpp"
#include "rack_settings.hpp"
#include "rack_space.hpp"
#include "rack_voice.hpp"
#include <optional>

namespace chroma {

/// The voices, their notes and their space.
class RackEngine {
public:
  static constexpr int VOICES = 32, SIXTEEN = 16; // the web's sixteen come first and never change
  explicit RackEngine(double rate);
  void set(const RackSettings &s);
  void push(const RackEvent &e);
  /// Lets every note go and drops what is still to come. The space rings out.
  void release();
  /// Silence at once, the space too.
  void clear();
  /// Writes the next `n` samples, which must lie within one block.
  void process(float *left, float *right, Sample from, int n);

private:
  double rate;
  RackSettings settings, bed, now[VOICES], spaceNow;
  std::vector<RackVoice> voices;
  RackSpace space;
  Patchbay bay, more; // the web's voices and the space; the voices past them
  // Struck up to 0.7 s ahead by Strum, and an open point says how it is sixty times a second.
  RackEvents<2048> events;
  struct Pan { double at = 0, left = 0, right = 0, leftStep = 0, rightStep = 0, trim = 1; } pans[VOICES];
  double crowd = 1, crowdStep = 0, gain = RackSettings{}.level;
  const RackSettings &of(int voice) const { return playsBed(voice) ? bed : settings; }
  RackSettings dialsOf(int voice) const { return (voice < SIXTEEN ? bay : more).voice(of(voice), voice % SIXTEEN); }
  void apply(const RackEvent &e);
  void startBlock();
};

/// What a scan point asks of its voice. `strike` says whether a note starts now, for a scan
/// that decides that itself.
struct ScanVoice { double hz = 0, level = 0, bright = 0, pan = 0; bool open = false; std::optional<bool> strike{}; };

/// Turns the scan points into notes. A voice is struck when its gate opens and when its note
/// changes, and never faster than a player could.
class Striker {
public:
  /// `at` in seconds. Nothing for a voice that is closed and was already.
  std::optional<RackEvent> read(int voice, double at, const ScanVoice &v, double strum);
  void reset() { *this = {}; }
private:
  struct { double at = -1, hz = 0, due = -1; bool struck = false, sent = false; } last[RackEngine::VOICES];
  double rollAt = -1;
  int rolled = 0;
};

/// The Rack as the scanner sees it.
class Rack {
public:
  /// The share of a scan point's weighted level a voice takes, so a loud low note stays under 1.
  static constexpr double VOICE_LEVEL = 0.7;
  explicit Rack(double r) : rate(r), engine(r), oscillators(1), level(0) {}
  /// Before each scan and each block. Nothing gives the scanner its oscillators back.
  void set(const std::optional<RackSettings> &s, Sample now);
  bool playing() const { return on; }
  /// One scan point at `at`, in samples. Returns what it makes the voice do, if the Rack plays.
  std::optional<RackEvent> voice(int i, double at, const ScanVoice &v);
  /// The scanner stopped: lets the notes go.
  void stop(Sample now);
  /// The notes ring out and playing goes on.
  void letGo() { release(); }
  /// Fades the oscillators' sound as the Rack comes and goes, and adds the Rack's. The samples
  /// must lie within one block.
  void render(float *left, float *right, Sample from, int n);

private:
  double rate;
  RackEngine engine;
  Striker striker;
  Glide oscillators, level;
  double strum = 0;
  bool on = false;
  std::optional<Sample> stopped;
  void release() { striker.reset(); engine.release(); }
};

} // namespace chroma
