#include "rack_cables.hpp"

namespace chroma {
namespace {
/// How long a jump takes: short enough to hear as a step, long enough not to click.
constexpr double SLEW = 0.012;
/// Random steps a second from the speed dial, 0.05 to 8. The slow voltage moves at a quarter of it.
double cableHz(double rate) { return 0.05 * std::pow(160, rate); }
constexpr double RackSettings::*DIALS[] = {&RackSettings::timbre, &RackSettings::tone, &RackSettings::decay, &RackSettings::body,
  &RackSettings::hold, &RackSettings::space, &RackSettings::shimmer, &RackSettings::echo}; // as CableTo
} // namespace

Patchbay::Patchbay(double r, int count, uint32_t seed) : rate(r), dice(seed) {
  for (int k = 0; k <= count; k++) voltages.push_back({Noise(seed + 1 + static_cast<uint32_t>(k))});
}

void Patchbay::step(const RackSettings &s) {
  if (!s.cabled()) return;
  const double dt = BLOCK / rate, hz = cableHz(s.rate), slew = 1 - std::exp(-dt / SLEW);
  clock += dt * hz;
  const bool tick = clock >= 1;
  if (tick) clock = std::fmod(clock, 1);
  for (Voltages &v : voltages) {
    if (tick) v.target = dice.next();
    v.slow = v.wander.step(v.noise, dt * hz * 0.25);
    v.steps += (v.target - v.steps) * slew;
  }
}

void Patchbay::hear(int k, double bright, double hz) {
  Voltages &v = voltages[static_cast<size_t>(k)], &all = voltages.back();
  v.light = 2 * bright - 1;
  v.note = std::clamp(std::log2(hz / 220) / 2, -1.0, 1.0);
  // The space hears the notes together, each new one a little.
  all.light += (v.light - all.light) * 0.2;
  all.note += (v.note - all.note) * 0.2;
}

RackSettings Patchbay::read(RackSettings s, const Voltages &v, bool space) {
  const double from[] = {v.light, v.slow, v.steps, v.note}; // as CableFrom
  for (const Cable &c : s.cables) {
    if (c.amount == 0 || (c.to >= CableTo::space) != space) continue;
    double &dial = s.*DIALS[static_cast<int>(c.to)];
    dial = std::clamp(dial + c.amount * from[static_cast<int>(c.from)], 0.0, 1.0);
  }
  return s;
}

} // namespace chroma
