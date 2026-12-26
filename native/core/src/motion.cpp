#include "motion.hpp"
#include <algorithm>
#include <array>
#include <cmath>

namespace chroma {
namespace {
constexpr int W = Motion::W, H = Motion::H;
constexpr size_t PLACES = Motion::PLACES;
constexpr double APART = 0.03; // s: at 60 frames a second, one frame to the next changes too little
constexpr double LONGEST = 0.5; // s without a frame: it was paused, or somewhere else
constexpr double CUT = 0.3;    // of the picture's whole range, on average: another scene
constexpr float NOISE = 0.02f; // less than this is the camera's grain
constexpr int REACH = 3;       // places a frame may move something and still be followed
size_t place(int x, int y) { return static_cast<size_t>(y) * W + static_cast<size_t>(x); }
} // namespace

Motion::At Motion::at(double x, double y) const {
  if (amount.empty()) return {};
  const size_t p = place(std::clamp(static_cast<int>(x * W), 0, W - 1), std::clamp(static_cast<int>(y * H), 0, H - 1));
  return {amount[p], across[p], down[p]};
}
void Motion::add(Motion &earlier) {
  if (earlier.amount.empty()) return;
  if (amount.empty()) { std::swap(*this, earlier); return; }
  for (size_t p = 0; p < PLACES; p++) if (earlier.amount[p] > amount[p]) { amount[p] = earlier.amount[p]; across[p] = earlier.across[p]; down[p] = earlier.down[p]; }
}

Motion MotionSense::see(const uint8_t *rgba, int w, int h, double seconds) {
  Small now{seconds, std::vector<float>(PLACES * 3), {}};
  for (int j = 0; j < H; j++) for (int i = 0; i < W; i++) {
    const int x0 = i * w / W, x1 = std::max(x0 + 1, (i + 1) * w / W), y0 = j * h / H, y1 = std::max(y0 + 1, (j + 1) * h / H);
    int sum[3]{};
    for (int y = y0; y < std::min(y1, h); y++) for (int x = x0; x < std::min(x1, w); x++) {
      const uint8_t *p = rgba + (static_cast<size_t>(y) * static_cast<size_t>(w) + static_cast<size_t>(x)) * 4;
      for (int c = 0; c < 3; c++) sum[c] += p[c];
    }
    for (int c = 0; c < 3; c++) now.colour[place(i, j) * 3 + static_cast<size_t>(c)] = static_cast<float>(sum[c]) / static_cast<float>(255 * (x1 - x0) * (y1 - y0));
  }
  now.light.resize(PLACES);
  for (size_t p = 0; p < PLACES; p++) now.light[p] = 0.2126f * now.colour[p * 3] + 0.7152f * now.colour[p * 3 + 1] + 0.0722f * now.colour[p * 3 + 2];
  Motion out{std::vector<float>(PLACES), std::vector<float>(PLACES), std::vector<float>(PLACES)};
  if (!before.empty() && (seconds <= before.back().at || seconds - before.back().at > LONGEST)) before.clear(); // it went round, or was moved
  // The newest that is far enough back.
  while (before.size() > 1 && seconds - before[1].at >= APART) before.pop_front();
  if (!before.empty()) {
    const Small &then = before.front();
    std::vector<float> change(PLACES), sorted(PLACES);
    double all = 0;
    for (size_t c = 0; c < 3; c++) {
      for (size_t p = 0; p < PLACES; p++) sorted[p] = change[p] = now.colour[p * 3 + c] - then.colour[p * 3 + c];
      // A light that goes on, or a camera that finds its exposure, changes every place alike.
      std::nth_element(sorted.begin(), sorted.begin() + PLACES / 2, sorted.end());
      for (size_t p = 0; p < PLACES; p++) { all += std::fabs(change[p]); out.amount[p] = std::max(out.amount[p], std::fabs(change[p] - sorted[PLACES / 2])); }
    }
    if (all / (3 * PLACES) > CUT) { std::fill(out.amount.begin(), out.amount.end(), 0.0f); before.clear(); }
    else {
      const auto took = static_cast<float>(seconds - then.at);
      // Where each moving place was: the shift at which the five by five around it fit best.
      const auto misfit = [&](int x, int y, int dx, int dy) {
        float sum = 0;
        for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
          const size_t a = place(std::clamp(x + i, 0, W - 1), std::clamp(y + j, 0, H - 1)), b = place(std::clamp(x + i - dx, 0, W - 1), std::clamp(y + j - dy, 0, H - 1));
          sum += std::fabs(now.light[a] - then.light[b]);
        }
        return sum;
      };
      for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) {
        const size_t p = place(x, y);
        if (out.amount[p] < NOISE) { out.amount[p] = 0; continue; }
        float best = 1e9f;
        int bx = 0, by = 0;
        for (int j = -REACH; j <= REACH; j++) for (int i = -REACH; i <= REACH; i++) {
          const float m = misfit(x, y, i, j) + 0.01f * static_cast<float>(std::abs(i) + std::abs(j)); // the shorter way when they fit alike
          if (m < best) { best = m; bx = i; by = j; }
        }
        // Between places: the small shift that takes what is left away (Lucas and Kanade's), across and down together, or a slant is taken for a turn.
        double xx = 1e-4, yy = 1e-4, xy = 0, xr = 0, yr = 0;
        const auto light = [](const Small &s, int u, int v) { return static_cast<double>(s.light[place(std::clamp(u, 0, W - 1), std::clamp(v, 0, H - 1))]); };
        for (int v = y - 3; v <= y + 3; v++) for (int u = x - 3; u <= x + 3; u++) {
          const int a = u - bx, b = v - by;
          const double gx = (light(now, u + 1, v) - light(now, u - 1, v) + light(then, a + 1, b) - light(then, a - 1, b)) / 4;
          const double gy = (light(now, u, v + 1) - light(now, u, v - 1) + light(then, a, b + 1) - light(then, a, b - 1)) / 4, rest = light(now, u, v) - light(then, a, b);
          xx += gx * gx; yy += gy * gy; xy += gx * gy; xr -= gx * rest; yr -= gy * rest;
        }
        const double whole = xx * yy - xy * xy;
        const auto fx = static_cast<float>(std::clamp((yy * xr - xy * yr) / whole, -1.0, 1.0)), fy = static_cast<float>(std::clamp((xx * yr - xy * xr) / whole, -1.0, 1.0));
        out.across[p] = (static_cast<float>(bx) + fx) / W / took;
        out.down[p] = (static_cast<float>(by) + fy) / H / took;
      }
      // Seven places across agree on one way: a single one sees only a piece of an edge, which looks the same along itself.
      const std::vector<float> across = out.across, down = out.down;
      for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) {
        if (out.amount[place(x, y)] <= 0) continue;
        float all = 0, right = 0, low = 0;
        for (int v = std::max(0, y - 3); v <= std::min(H - 1, y + 3); v++) for (int u = std::max(0, x - 3); u <= std::min(W - 1, x + 3); u++) {
          const size_t p = place(u, v);
          all += out.amount[p]; right += out.amount[p] * across[p]; low += out.amount[p] * down[p];
        }
        out.across[place(x, y)] = right / all; out.down[place(x, y)] = low / all;
      }
    }
  }
  before.push_back(std::move(now));
  return out;
}

MotionGate::Heard MotionGate::hear(double at, const Motion::At &m, double needed, double hold) {
  const bool was = moving;
  moving = m.amount > (was ? needed * 0.6 : needed); // or it chatters at the edge
  Heard h;
  if (moving) {
    const double now = std::min(1.0, 0.3 + 0.7 * std::sqrt(std::max(0.0, m.amount - needed)));
    // Again and again while it goes on: every 0.6 s for the least, 0.2 s for the most.
    const double wait = 0.6 - 0.4 * std::min(1.0, m.amount * 1.5);
    h.strikes = (!was && at - struck >= 0.12) || at - struck >= wait;
    if (h.strikes) { struck = at; strength = now; until = at + std::max(0.15, hold); }
    else strength = std::max(strength, now);
    across = m.across; down = m.down;
  } else across = down = 0;
  h.on = moving ? struck > -1e8 : at < until;
  h.strength = strength; h.across = across; h.down = down;
  return h;
}

} // namespace chroma
