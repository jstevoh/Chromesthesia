// The Rack's cables: src/rack/cables.ts. A moving voltage patched to a dial, as on a modular.
// Each voice has its own voltages, so sixteen points never move together.
//
//   light  how bright the point's pixel is       slow  a random voltage that glides
//   steps  a random one that jumps on a clock     note  how high the note is
#pragma once
#include "rack_settings.hpp"
#include "rack_voice.hpp"

namespace chroma {

class Patchbay {
public:
  /// For `count` voices and the space they share.
  Patchbay(double rate, int count, uint32_t seed);
  /// Moves the voltages on by BLOCK samples.
  void step(const RackSettings &s);
  /// What voice `k` hears of the picture and of its own note.
  void hear(int k, double bright, double hz);
  /// The dials as the cables hold them now, for voice `k`, or for the space.
  RackSettings voice(const RackSettings &s, int k) const { return read(s, voltages[static_cast<size_t>(k)], false); }
  RackSettings space(const RackSettings &s) const { return read(s, voltages.back(), true); }
private:
  struct Voltages {
    Noise noise;
    Wander wander{1};
    double light = 0, slow = 0, steps = 0, note = 0, target = 0;
  };
  double rate, clock = 1;
  Noise dice;
  std::vector<Voltages> voltages; // the space's own last
  static RackSettings read(RackSettings s, const Voltages &v, bool space);
};

} // namespace chroma
