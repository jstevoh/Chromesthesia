#include "wave.hpp"
#include "pitch.hpp"
#include <algorithm>
#include <cmath>
#include <complex>

namespace chroma {
namespace {
constexpr double PI = 3.141592653589793;

/// The sum of partials c[k]·e^(2πikx/N), in place.
void inverseFft(std::vector<std::complex<double>> &c) {
  const size_t n = c.size();
  for (size_t i = 1, j = 0; i < n; i++) {
    size_t bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) std::swap(c[i], c[j]);
  }
  for (size_t len = 2; len <= n; len <<= 1) {
    std::vector<std::complex<double>> turn(len / 2);
    for (size_t k = 0; k < len / 2; k++) turn[k] = std::polar(1.0, 2 * PI * static_cast<double>(k) / static_cast<double>(len));
    for (size_t i = 0; i < n; i += len)
      for (size_t k = 0; k < len / 2; k++) {
        const auto a = c[i + k], b = c[i + k + len / 2] * turn[k];
        c[i + k] = a + b; c[i + k + len / 2] = a - b;
      }
  }
}

Wave sines(double rate, double (*partial)(int), int count = Wave::PARTIALS - 1) {
  std::vector<double> b(static_cast<size_t>(count));
  for (int k = 1; k <= count; k++) b[static_cast<size_t>(k - 1)] = partial(k);
  return Wave({}, b, 0, rate);
}
Wave cosines(double rate, const std::vector<double> &a) { return Wave(a, {}, 0, rate); }
} // namespace

Wave::Wave(const std::vector<double> &a, const std::vector<double> &b, double level, double rate)
  : lowest(static_cast<float>(rate / 2 / PARTIALS)) {
  const int count = static_cast<int>(std::max(a.size(), b.size())), many = static_cast<int>(PER_OCTAVE * std::log2(SIZE) + 0.5);
  int before = -1;
  for (int r = 0; r < many; r++) {
    const int fit = std::min(count, static_cast<int>(std::pow(2, -static_cast<double>(r) / PER_OCTAVE) * PARTIALS));
    if (fit == before) { ranges.push_back(ranges.back()); continue; }
    before = fit;
    std::vector<std::complex<double>> c(SIZE);
    for (size_t k = 0; k < static_cast<size_t>(fit); k++) c[k + 1] = {k < a.size() ? a[k] : 0, k < b.size() ? -b[k] : 0};
    inverseFft(c);
    if (level == 0) { // set by the first, fullest table, for them all
      for (const auto &v : c) level = std::max(level, std::fabs(v.real()));
      level = level > 0 ? 1 / level : 1;
    }
    auto table = std::make_shared<std::vector<float>>(SIZE);
    for (size_t k = 0; k < SIZE; k++) (*table)[k] = static_cast<float>(c[k].real() * level);
    ranges.push_back(std::move(table));
  }
}

Wave::Pair Wave::at(float hz) const {
  const float ratio = hz > 0 ? hz / lowest : 0.5f, last = static_cast<float>(ranges.size() - 1);
  const float place = std::clamp(1 + std::log2(ratio) * PER_OCTAVE, 0.0f, last);
  const auto r = static_cast<size_t>(place);
  return {ranges[r]->data(), ranges[std::min(r + 1, ranges.size() - 1)]->data(), place - static_cast<float>(r)};
}

Waves::Waves(double rate)
  : sine(sines(rate, [](int) { return 1.0; }, 1)),
    triangle(sines(rate, [](int k) { return k % 2 ? 2 * (4 / (k * PI) / (k * PI)) * (k % 4 == 1 ? 1 : -1) : 0; })),
    square(sines(rate, [](int k) { return k % 2 ? 4 / (k * PI) : 0; })),
    sawtooth(sines(rate, [](int k) { return 2 / (k * PI) * (k % 2 ? 1 : -1); })),
    organ(cosines(rate, {1, 0.5, 0.33, 0.25, 0.2, 0.16, 0.14, 0.12})),
    brass(cosines(rate, {1, 0.4, 0.1, 0.05, 0.02, 0.01})),
    strings(cosines(rate, {1, 0.8, 0.6, 0.4, 0.2, 0.1})),
    electricPiano(cosines(rate, {1, 0.2, 0.05, 0.01})) {
  for (std::vector<double> p : {std::vector<double>{1, 0.12}, {1, 0, 0.3, 0, 0.1}, {1, 0.45, 0.12, 0.08}, {1, 0.3, 0.35, 0.18, 0.12, 0.06}}) {
    double power = 0;
    for (const double x : p) power += x * x;
    tones.emplace_back(std::vector<double>{}, p, 1 / std::sqrt(power), rate);
  }
}

const Wave *Waves::pick(int chosen, int voice, int voices, double hue) const {
  switch (chosen) { // the order of params.cpp's WAVE_NAMES
    case 1: return &sine;
    case 2: return &triangle;
    case 3: return &square;
    case 4: return &sawtooth;
    case 5: return &organ;
    case 6: return &brass;
    case 7: return &strings;
    case 8: return &electricPiano;
    default: return voices < FULL ? &tones[static_cast<size_t>(voice) % tones.size()] : hue >= 0.33 && hue < 0.66 ? &triangle : &sine;
  }
}

void Oscillator::fill(float *out, const float *hz, int n) {
  constexpr unsigned MASK = Wave::SIZE - 1;
  float held = -1;
  Wave::Pair t{};
  for (int k = 0; k < n; k++) {
    if (hz[k] != held) t = wave->at(held = hz[k]);
    const auto i = static_cast<unsigned>(phase);
    const auto f = static_cast<float>(phase - i);
    const double move = hz[k] * step;
    const auto read = [&](const float *x) {
      if (move >= 0.3) return x[i & MASK] + (x[(i + 1) & MASK] - x[i & MASK]) * f;
      // Low notes step through the table slowly: a curve through three points, or it hisses.
      const float a = x[(i - 1) & MASK], b = x[i & MASK], c = x[(i + 1) & MASK];
      return b + 0.5f * f * (c - a + f * (a - 2 * b + c));
    };
    const float more = read(t.more);
    out[k] = more + (read(t.fewer) - more) * t.mix;
    phase += move;
    while (phase >= Wave::SIZE) phase -= Wave::SIZE;
  }
}

} // namespace chroma
