// What a Rack patch holds, and the notes its voices play: src/rack/settings.ts.
#pragma once
#include "dsp.hpp"
#include <array>

namespace chroma {

enum class RackModel { fold, ladder, string, bell, none }; // `none`: no bed, or a voice its oscillator plays

/// A moving voltage patched to a dial (rack_cables.hpp).
enum class CableFrom { light, slow, steps, note };
enum class CableTo { timbre, tone, decay, body, hold, space, shimmer, echo };
struct Cable { CableFrom from = CableFrom::light; CableTo to = CableTo::timbre; double amount = 0; }; // 0: not plugged in
constexpr int MAX_CABLES = 4;

/// Every dial runs 0 to 1 but the echo's time, in seconds.
struct RackSettings {
  RackModel model = RackModel::fold, bed = RackModel::none;
  double timbre = 0.4, tone = 0.5, attack = 0, decay = 0.5, hold = 0, body = 0.3, drift = 0.3, level = 0.5, strum = 0.3;
  double space = 0.35, size = 0.6, shimmer = 0, echo = 0.2, echoTime = 0.38, echoFeedback = 0.4;
  double rate = 0.45; // the random voltages' speed
  std::array<Cable, MAX_CABLES> cables{};
  bool cabled() const { for (const Cable &c : cables) if (c.amount != 0) return true; return false; }
};

/// The voices that play the bed when there is one: the scan points with the lowest notes.
constexpr int BED_FROM = 12;
/// So do the last four of every sixteen.
constexpr bool playsBed(int voice) { return voice % 16 >= BED_FROM; }
/// The bed's own shape: the patch's tone, but slow to rise and held while its gate is open.
inline RackSettings bedOf(RackSettings s) {
  if (s.bed == RackModel::none) return s;
  s.model = s.bed; s.timbre = 0.25 + 0.4 * s.timbre; s.tone *= 0.75; s.attack = std::max(0.55, s.attack);
  s.decay = std::max(0.7, s.decay); s.hold = std::max(0.75, s.hold); s.body = std::max(0.5, s.body); s.drift = std::max(0.5, s.drift);
  return s;
}

/// One voice at one moment, `at` in seconds since the engine started.
struct RackEvent {
  double at;
  int voice;
  double hz, level, bright, pan; // level and bright 0 to 1, pan -1 to 1
  bool open, strike;
};

/// Notes to come, in time order, in room made up front.
template <int ROOM> class RackEvents {
  static_assert((ROOM & (ROOM - 1)) == 0);
public:
  bool full() const { return count == ROOM; }
  bool due(double by) const { return count && at(0).at <= by; }
  const RackEvent *next() const { return count ? &at(0) : nullptr; }
  RackEvent pop() { const RackEvent e = at(0); first = (first + 1) & (ROOM - 1); count--; return e; }
  void insert(const RackEvent &e) {
    assert(!full());
    int i = count++;
    for (; i > 0 && at(i - 1).at > e.at; i--) at(i) = at(i - 1);
    at(i) = e;
  }
  /// Forgets what `voice` had from `from` on.
  void drop(int voice, double from) {
    int kept = 0;
    for (int i = 0; i < count; i++) if (at(i).voice != voice || at(i).at < from) at(kept++) = at(i);
    count = kept;
  }
  void clear() { count = 0; }
private:
  std::array<RackEvent, ROOM> events{};
  int first = 0, count = 0;
  RackEvent &at(int i) { return events[static_cast<size_t>((first + i) & (ROOM - 1))]; }
  const RackEvent &at(int i) const { return events[static_cast<size_t>((first + i) & (ROOM - 1))]; }
};

} // namespace chroma
