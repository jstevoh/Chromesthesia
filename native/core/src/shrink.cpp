// A large frame that another program drew, made small enough to scan. ChromaGlass's plate is up to
// 3840 x 2160 in half floats and comes 60 times a second (plan/2.77.md), so only some of its pixels are
// read: up to four by four, evenly spread, for each one of the small picture. On the processor,
// because the graphics chip is busy with the plate itself and answers late.
#include "chroma_core.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <cstring>
#include <memory>
#include <vector>

namespace {

constexpr int MOST_TAPS = 4;
constexpr int FULL = 4095; // what a table calls 1

double linear(double v) { return v <= 0.04045 ? v / 12.92 : std::pow((v + 0.055) / 1.055, 2.4); }
double coded(double v) { return v <= 0.0031308 ? v * 12.92 : 1.055 * std::pow(v, 1 / 2.4) - 0.055; }

/// Every half float as 0 to FULL. A lamp brighter than white is white, and what is no number is black.
const std::array<uint16_t, 65536> &halves() {
  static const auto table = [] {
    auto all = std::make_unique<std::array<uint16_t, 65536>>();
    for (uint32_t h = 0; h < 65536; h++) {
      const int exponent = static_cast<int>(h >> 10 & 31), part = static_cast<int>(h & 1023);
      double v = exponent ? std::ldexp(1024 + part, exponent - 25) : std::ldexp(part, -24);
      if (h & 0x8000 || (exponent == 31 && part)) v = 0;
      (*all)[h] = static_cast<uint16_t>(std::lround(std::min(v, 1.0) * FULL));
    }
    return all;
  }();
  return *table;
}

/// Display P3 to sRGB. Both have the same curve and the same white.
struct FromP3 {
  static constexpr int FINE = 16383;
  std::array<float, FULL + 1> light;
  std::array<uint8_t, FINE + 1> code;
  FromP3() {
    for (int k = 0; k <= FULL; k++) light[static_cast<size_t>(k)] = static_cast<float>(linear(static_cast<double>(k) / FULL));
    for (int k = 0; k <= FINE; k++) code[static_cast<size_t>(k)] = static_cast<uint8_t>(std::lround(coded(static_cast<double>(k) / FINE) * 255));
  }
  void put(const int from[3], uint8_t *to) const {
    const float r = light[static_cast<size_t>(from[0])], g = light[static_cast<size_t>(from[1])], b = light[static_cast<size_t>(from[2])];
    const float out[3] = {1.2249402f * r - 0.2249402f * g, -0.0420570f * r + 1.0420570f * g, -0.0196376f * r - 0.0786360f * g + 1.0982736f * b};
    for (int c = 0; c < 3; c++) to[c] = code[static_cast<size_t>(std::clamp(out[c], 0.0f, 1.0f) * FINE + 0.5f)];
  }
};

/// Where the taps fall along one side.
std::vector<int> places(int large, int small, int taps) {
  std::vector<int> at;
  at.reserve(static_cast<size_t>(small * taps));
  for (int k = 0; k < small * taps; k++) at.push_back(std::min(large - 1, static_cast<int>((k + 0.5) * large / (small * taps))));
  return at;
}
int tapsFor(int large, int small) { return std::clamp((large + small - 1) / small, 1, MOST_TAPS); }

/// `add` adds one pixel's red, green and blue, each 0 to `full`.
template <int BYTES, class Add> void shrink(const uint8_t *pixels, int w, int h, size_t row, bool p3, uint8_t *out, int ow, int oh, int full, Add add) {
  static const FromP3 fromP3;
  const int across = tapsFor(w, ow), down = tapsFor(h, oh), taps = across * down;
  const std::vector<int> xs = places(w, ow, across), ys = places(h, oh, down);
  std::vector<uint32_t> sums(static_cast<size_t>(ow) * 3);
  for (int y = 0; y < oh; y++) {
    std::fill(sums.begin(), sums.end(), 0);
    for (int t = 0; t < down; t++) {
      const uint8_t *line = pixels + static_cast<size_t>(ys[static_cast<size_t>(y * down + t)]) * row;
      const int *x = xs.data();
      for (int k = 0; k < ow; k++) for (int s = 0; s < across; s++) add(line + static_cast<size_t>(*x++) * BYTES, &sums[static_cast<size_t>(k) * 3]);
    }
    for (int k = 0; k < ow; k++, out += 4) {
      const uint32_t *sum = &sums[static_cast<size_t>(k) * 3];
      if (p3) {
        int mean[3];
        for (int c = 0; c < 3; c++) mean[c] = static_cast<int>(std::lround(static_cast<double>(sum[c]) * FULL / (taps * full)));
        fromP3.put(mean, out);
      } else for (int c = 0; c < 3; c++) out[c] = static_cast<uint8_t>((sum[c] * 255ull * 2 + static_cast<uint32_t>(taps * full)) / static_cast<uint32_t>(2 * taps * full));
      out[3] = 255;
    }
  }
}

} // namespace

bool chroma_shrink(const void *pixels, int width, int height, size_t row_bytes, ChromaPixels kind, bool p3, uint8_t *rgba, int to_width, int to_height) {
  const size_t each = kind == CHROMA_RGBA_HALF ? 8 : 4;
  if (!pixels || !rgba || width < 1 || height < 1 || to_width < 1 || to_height < 1 || row_bytes / each < static_cast<size_t>(width)) return false;
  const uint8_t *from = static_cast<const uint8_t *>(pixels);
  if (kind == CHROMA_BGRA8) {
    shrink<4>(from, width, height, row_bytes, p3, rgba, to_width, to_height, 255, [](const uint8_t *p, uint32_t *sum) { sum[0] += p[2]; sum[1] += p[1]; sum[2] += p[0]; });
    return true;
  }
  if (kind != CHROMA_RGBA_HALF) return false;
  const auto &half = halves();
  shrink<8>(from, width, height, row_bytes, p3, rgba, to_width, to_height, FULL, [&half](const uint8_t *p, uint32_t *sum) {
    uint16_t x[3];
    std::memcpy(x, p, sizeof x);
    for (int c = 0; c < 3; c++) sum[c] += half[x[c]];
  });
  return true;
}

// Liquid light is dark: on one of ChromaGlass's plates, Ferro Paint, a point in twenty is brighter than a third of white, and
// the patches wait for more light than that. So the picture is brought up, as a camera opens for a dark room: all
// colours by the same factor, which keeps their hues, until its lightest twentieth is nearly white.
double chroma_expose(uint8_t *rgba, int width, int height, double seconds, double before) {
  constexpr double AIM = 0.85 * 255, MOST = 4, SETTLES = 1.5; // four times at most, so that a plate fading to black still goes quiet
  const size_t count = width > 0 && height > 0 ? static_cast<size_t>(width) * static_cast<size_t>(height) : 0;
  if (!rgba || !count) return before;
  uint32_t of[256]{};
  for (size_t k = 0; k < count; k++) { const uint8_t *p = rgba + 4 * k; of[std::max({p[0], p[1], p[2]})]++; }
  int light = 255;
  for (size_t above = of[255]; light > 0 && above < count / 20; above += of[--light]) {}
  const double wish = std::clamp(AIM / std::max(light, 1), 1.0, MOST);
  // It opens slowly and closes three times as fast: a flash must not be heard as white for long.
  const double gain = before < 1 ? wish : before + (wish - before) * (1 - std::exp(-std::max(0.0, seconds) * (wish < before ? 3 : 1) / SETTLES));
  if (gain < 1.001) return gain;
  for (size_t k = 0; k < count; k++) {
    uint8_t *p = rgba + 4 * k;
    // The factor of each pixel stops where its brightest colour is white, or a hue would drift.
    const double most = std::min(gain, 255.0 / std::max({p[0], p[1], p[2], uint8_t{1}}));
    for (int c = 0; c < 3; c++) p[c] = static_cast<uint8_t>(p[c] * most + 0.5);
  }
  return gain;
}
