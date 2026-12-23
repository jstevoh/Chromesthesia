#include "compressor.hpp"
#include <algorithm>
#include <cmath>

namespace chroma {
namespace {
double db(double x) { return 20 * std::log10(x); }
double undb(double x) { return std::pow(10, x / 20); }
constexpr double HALF_PI = 1.5707963267948966;
}

Compressor::Compressor(double r) : rate(r), ahead(static_cast<size_t>(0.006 * r)) {
  for (auto &d : delay) d.assign(std::max<size_t>(1, ahead), 0);
  set(settings);
}

void Compressor::clear() {
  for (auto &d : delay) std::fill(d.begin(), d.end(), 0.0f);
  average = taken = 0;
  gain = speed = wanted = 1;
  deepest = -1;
  until = 0;
  at = 0;
}

/// Straight to the threshold, then bending over exponentially.
double Compressor::knee(double x, double k) const {
  return x < linearThreshold ? x : linearThreshold + (1 - std::exp(-k * (x - linearThreshold))) / k;
}
double Compressor::slopeAt(double x, double k) const {
  if (x < linearThreshold) return 1;
  const double x2 = x * 1.001;
  return (db(knee(x2, k)) - db(knee(x, k))) / (db(x2) - db(x));
}
double Compressor::shape(double x, double k) const {
  return x < kneeEnd ? knee(x, k) : undb(kneeEndOut + (db(x) - kneeEndDb) / settings.ratio);
}

void Compressor::set(const Settings &s) {
  settings = s;
  linearThreshold = undb(s.thresholdDb);
  kneeEndDb = s.thresholdDb + s.kneeDb;
  kneeEnd = undb(kneeEndDb);
  // How sharply it has to bend for the knee to end at the ratio's own slope.
  double least = 0.1, most = 10000;
  bend = 5;
  for (int n = 0; n < 15; n++) {
    if (slopeAt(kneeEnd, bend) < 1 / s.ratio) most = bend; else least = bend;
    bend = std::sqrt(least * most);
  }
  kneeEndOut = db(knee(kneeEnd, bend));
  makeUp = std::pow(1 / shape(1, bend), 0.6);

  // Release: a curve through four rates, slower the less is being taken away.
  const double frames = s.release * rate, y1 = 0.09 * frames, y2 = 0.16 * frames, y3 = 0.42 * frames, y4 = 0.98 * frames;
  release[0] = y1;
  release[1] = -1.5788320352845888 * y1 + 2.3305837032074286 * y2 - 0.9141194204840429 * y3 + 0.1623677525612032 * y4;
  release[2] = 0.5334142869106424 * y1 - 1.272736789213631 * y2 + 0.9258856042207512 * y3 - 0.18656310191776226 * y4;
  release[3] = 0.08783463138207234 * y1 - 0.1694162967925622 * y2 + 0.08588057951595272 * y3 - 0.00429891410546283 * y4;
  release[4] = -0.042416883008123074 * y1 + 0.1115693827987602 * y2 - 0.09764676325265872 * y3 + 0.028494263462021576 * y4;
}

void Compressor::look() {
  if (!std::isfinite(average)) average = 1;
  wanted = std::asin(std::clamp(average, 0.0, 1.0)) / HALF_PI;
  double apart = wanted > 0 ? db(gain / wanted) : 0;
  if (!std::isfinite(apart)) apart = -1;
  if (wanted > gain) {
    deepest = -1;
    const double x = 0.25 * (std::clamp(apart, -12.0, 0.0) + 12);
    const double frames = release[0] + x * (release[1] + x * (release[2] + x * (release[3] + x * release[4])));
    speed = undb(5 / frames);
  } else {
    deepest = deepest == -1 ? apart : std::max(deepest, apart);
    speed = 1 - std::pow(0.25 / std::max(0.5, deepest), 1 / (std::max(0.001, settings.attack) * rate));
  }
}

void Compressor::process(float *left, float *right, int n) {
  const double letGo = 0.0025 * rate;
  for (int k = 0; k < n; k++) {
    if (until == 0) { look(); until = DIVISION; }
    until--;
    const double loud = std::max(std::fabs(left[k]), std::fabs(right[k]));
    const double allowed = loud <= 0.0001 ? 1 : shape(loud, bend) / loud;
    const double pace = allowed > average ? undb(std::max(2.0, -db(allowed)) / letGo) - 1 : 1;
    average = std::min(1.0, average + (allowed - average) * pace);
    if (!std::isfinite(average)) average = 1;
    gain = std::min(1.0, speed < 1 ? gain + (wanted - gain) * speed : gain * speed);
    const double g = makeUp * std::sin(HALF_PI * gain);
    float *sides[] = {left, right};
    for (int c = 0; c < 2; c++) {
      const float late = delay[c][at];
      delay[c][at] = sides[c][k];
      sides[c][k] = static_cast<float>(late * g);
    }
    at = at + 1 == delay[0].size() ? 0 : at + 1;
  }
  taken = std::max(0.0, -db(std::max(1e-6, std::sin(HALF_PI * gain))));
}

} // namespace chroma
