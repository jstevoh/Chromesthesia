#include "master.hpp"

namespace chroma {
namespace {
constexpr double GLIDE = 0.05; // how fast a level or a slider gets there: the time constant, in seconds
constexpr double Q = 0.7;      // dB: a gentle slope
}

Master::Master(double r, std::shared_ptr<const Impulse> room) : rate(r), glue(r), reverb(std::move(room)), stage(r) {}

void Master::setLevel(double v, bool heard, Sample now) {
  volume.to(heard ? v : 0, static_cast<double>(now), GLIDE * rate);
  gate.to(heard ? 1 : 0, static_cast<double>(now), GLIDE * rate);
}

void Master::setEffects(const MasterEffects &e, Sample now) {
  const auto glide = [&](Glide &g, double to) { g.to(to, static_cast<double>(now), GLIDE * rate); };
  glide(wet, e.reverbSend * 0.7);
  glide(dry, 1 - e.reverbSend * 0.3);
  // From transparent at 0 to heavy glue at 1.
  glue.set({e.compression > 0 ? -6 - e.compression * 24 : 0, 30 - e.compression * 20, 1 + e.compression * 5, 0.003, 0.25});
  // From clean at 0 to warm tape at 1, with what that adds in level taken back.
  drive = 1 + e.saturation * 6;
  glide(makeUp, 1 / (1 + e.saturation * 0.5));
  // 200 Hz at 0 to 20 kHz at 1, by ear.
  glide(cutoff, std::min(200 * std::pow(100, e.filterCutoff), 20000.0));
}

void Master::render(float *left, float *right, Sample from, int n) {
  float level[BLOCK], hz[BLOCK], other[BLOCK], wetLeft[BLOCK], wetRight[BLOCK];
  float *sides[2] = {left, right};

  volume.fill(level, from, n);
  cutoff.fill(hz, from, n);
  for (int k = 0; k < n; k++) {
    if (hz[k] != setHz) for (Lowpass &f : filters) f.set(setHz = hz[k], Q, rate);
    left[k] = filters[0].next(left[k] * level[k]);
    right[k] = filters[1].next(right[k] * level[k]);
  }

  const float hard = static_cast<float>(drive);
  makeUp.fill(level, from, n);
  for (int side = 0; side < 2; side++) {
    // The web's curve ends at full scale.
    saturation[side].process(sides[side], n, [hard](float x) { return std::tanh(hard * std::clamp(x, -1.0f, 1.0f)); });
    for (int k = 0; k < n; k++) sides[side][k] *= level[k];
  }

  glue.process(left, right, n);
  reverb.render(left, right, wetLeft, wetRight, n);
  dry.fill(level, from, n);
  wet.fill(other, from, n);
  for (int k = 0; k < n; k++) { left[k] = left[k] * level[k] + wetLeft[k] * other[k]; right[k] = right[k] * level[k] + wetRight[k] * other[k]; }
  gate.fill(level, from, n);
  for (int k = 0; k < n; k++) { left[k] *= level[k]; right[k] *= level[k]; }
  stage.process(left, right, n);
}

} // namespace chroma
