#include "surface.hpp"
#include <algorithm>
#include <cmath>

namespace chroma {
namespace {
constexpr int REACH = 4, SIDE = 2 * REACH + 1; // looks this far each way, in steps of a pixel at 320 × 180
constexpr double SAME = 0.1;                   // how far a colour may be from the one under the point and still be its area; 1 is black to white
} // namespace

Surface surfaceAt(const uint8_t *rgba, int w, int h, int x, int y) {
  const auto pixel = [&](int px, int py) { return rgba + (static_cast<size_t>(std::clamp(py, 0, h - 1)) * static_cast<size_t>(w) + static_cast<size_t>(std::clamp(px, 0, w - 1))) * 4; };
  const int step = std::max(1, (std::min(w, h) + 90) / 180);

  // ---------- Edges and texture ----------
  double light[SIDE + 2][SIDE + 2];
  for (int j = 0; j < SIDE + 2; j++) for (int i = 0; i < SIDE + 2; i++) {
    const uint8_t *p = pixel(x + (i - REACH - 1) * step, y + (j - REACH - 1) * step);
    light[j][i] = (0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]) / 255;
  }
  double sharpest = 0, rough = 0;
  for (int j = 1; j <= SIDE; j++) for (int i = 1; i <= SIDE; i++) {
    const auto &l = light;
    const double across = l[j - 1][i + 1] + 2 * l[j][i + 1] + l[j + 1][i + 1] - l[j - 1][i - 1] - 2 * l[j][i - 1] - l[j + 1][i - 1];
    const double down = l[j + 1][i - 1] + 2 * l[j + 1][i] + l[j + 1][i + 1] - l[j - 1][i - 1] - 2 * l[j - 1][i] - l[j - 1][i + 1];
    const double dx = i - 1 - REACH, dy = j - 1 - REACH, near = std::max(0.0, 1 - (dx * dx + dy * dy) / ((REACH + 1.0) * (REACH + 1)));
    sharpest = std::max(sharpest, std::hypot(across, down) / 4 * near);
    const double detail = l[j][i] - (l[j - 1][i] + l[j + 1][i] + l[j][i - 1] + l[j][i + 1]) / 4; // what the neighbours don't foretell
    rough += detail * detail;
  }

  // ---------- Size ----------
  const uint8_t *here = pixel(x, y);
  const auto differs = [&](const uint8_t *p) {
    const double r = p[0] - here[0], g = p[1] - here[1], b = p[2] - here[2];
    return r * r + g * g + b * b > SAME * SAME * 3 * 255 * 255;
  };
  int gone = 0, most = 0;
  for (const auto &[dx, dy] : {std::pair(1, 0), {1, 1}, {0, 1}, {-1, 1}, {-1, 0}, {-1, -1}, {0, -1}, {1, -1}}) {
    int far = 0;
    double off = 0;
    bool inside = true;
    for (int n = 1;; n++) {
      const int px = x + dx * n * step, py = y + dy * n * step;
      if (px < 0 || py < 0 || px >= w || py >= h) { most += n - 1; break; }
      if (!inside) continue;
      if (!differs(pixel(px, py))) { off = std::max(0.0, off - 0.5); far = n; }
      else if (++off >= 2) inside = false; // one odd pixel is not its end, but thin stripes are
    }
    gone += far;
  }
  // Roots, because most of an ordinary picture is soft and most of its areas are small.
  return {std::sqrt(std::min(1.0, sharpest)), std::sqrt(std::min(1.0, 2 * std::sqrt(rough / (SIDE * SIDE)))), most ? std::sqrt(static_cast<double>(gone) / most) : 1};
}

} // namespace chroma
