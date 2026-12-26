#include "platform.hpp"
#include <algorithm>
#include <cmath>
#include <utility>

namespace chroma::desktop {

// Each pixel is the average of what it covers, so that a large photo doesn't sparkle under the points.
Image Image::filling(double shape, int w, int h) const {
  Image made{w, h, std::vector<uint8_t>(static_cast<size_t>(w) * static_cast<size_t>(h) * 4)};
  if (width < 1 || height < 1) return made;
  const double shownW = std::min<double>(width, height * shape), shownH = std::min<double>(height, width / shape);
  struct Span { int from; std::vector<float> weights; };
  const auto spans = [](int size, int out, double shown) {
    std::vector<Span> all;
    const double step = shown / out, first = (size - shown) / 2;
    for (int k = 0; k < out; k++) {
      double a = first + k * step, b = a + step;
      if (step < 1) { a = (a + b) / 2 - 0.5; b = a + 1; } // larger than it was: between its neighbours
      const int from = std::clamp(static_cast<int>(std::floor(a)), 0, size - 1), to = std::clamp(static_cast<int>(std::ceil(b)), from + 1, size);
      Span span{from, {}};
      double sum = 0;
      for (int n = from; n < to; n++) { const double part = std::max(0.0, std::min<double>(b, n + 1) - std::max<double>(a, n)); span.weights.push_back(static_cast<float>(part)); sum += part; }
      if (sum <= 0) { span.weights.assign(1, 1.f); sum = 1; }
      for (float &weight : span.weights) weight = static_cast<float>(weight / sum);
      all.push_back(std::move(span));
    }
    return all;
  };
  const auto across = spans(width, w, shownW), down = spans(height, h, shownH);
  std::vector<float> row(static_cast<size_t>(w) * 4);
  for (int y = 0; y < h; y++) {
    std::fill(row.begin(), row.end(), 0.f);
    const Span &v = down[static_cast<size_t>(y)];
    for (size_t j = 0; j < v.weights.size(); j++) {
      const uint8_t *line = rgba.data() + (static_cast<size_t>(v.from) + j) * static_cast<size_t>(width) * 4;
      for (size_t x = 0; x < static_cast<size_t>(w); x++) {
        const Span &s = across[x];
        for (size_t i = 0; i < s.weights.size(); i++) for (size_t c = 0; c < 4; c++) row[x * 4 + c] += v.weights[j] * s.weights[i] * line[(static_cast<size_t>(s.from) + i) * 4 + c];
      }
    }
    for (size_t k = 0; k < row.size(); k++) made.rgba[static_cast<size_t>(y) * row.size() + k] = static_cast<uint8_t>(std::clamp(row[k] + 0.5f, 0.f, 255.f));
  }
  return made;
}

} // namespace chroma::desktop
