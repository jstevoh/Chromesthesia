#include "landscape.hpp"
#include <algorithm>
#include <cmath>

namespace chroma {

std::vector<float> heightsOf(const std::vector<uint8_t> &rgba, int w, int h) {
  const auto at = [w](int x, int y) { return static_cast<size_t>(y) * static_cast<size_t>(w) + static_cast<size_t>(x); };
  std::vector<float> row(rgba.size() / 4), out(row.size());
  // Each pixel with its neighbours, 1 2 1 both ways: a photo's grain would hiss.
  const auto soften = [](float a, float b, float c) { return 0.25f * a + 0.5f * b + 0.25f * c; };
  for (size_t k = 0; k < out.size(); k++) out[k] = (0.2126f * rgba[4 * k] + 0.7152f * rgba[4 * k + 1] + 0.0722f * rgba[4 * k + 2]) / 255;
  for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) row[at(x, y)] = soften(out[at(std::max(0, x - 1), y)], out[at(x, y)], out[at(std::min(w - 1, x + 1), y)]);
  for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) out[at(x, y)] = soften(row[at(x, std::max(0, y - 1))], row[at(x, y)], row[at(x, std::min(h - 1, y + 1))]);
  return out;
}

// ---------- The loops ----------

namespace {
using Place = Loops::Place;
double apart(const Place &a, const Place &b) { return std::hypot(a.x - b.x, a.y - b.y); }

/// One point's path, kept near the picture: a tangent goes to infinity.
struct Track {
  const Formula &fx, &fy;
  int point;
  double w, h;
  Place at(double t) const {
    const double x = fx.at(t, point, ScanFormula::POINTS, w, h), y = fy.at(t, point, ScanFormula::POINTS, w, h);
    return {static_cast<float>(std::isnan(x) ? w / 2 : std::clamp(x, -w, 2 * w)), static_cast<float>(std::isnan(y) ? h / 2 : std::clamp(y, -h, 2 * h))};
  }
};

struct Round { double seconds; bool closed; };

/// How far from its place the point is a round later, at times all over the round. No miss counts
/// for more than `most`: a jump may fall between a time and the one it is compared with.
constexpr int TIMES = 32, JUMPS = 2;
struct Missed { double sum = 0; int times = 0; };
Missed missed(const Track &track, double seconds, double most) {
  Missed m;
  for (int k = 0; k < TIMES; k++) {
    const double t = std::fmod(k * 0.618034, 1) * seconds, off = apart(track.at(t + seconds), track.at(t));
    m.sum += std::min(off, most); m.times += off >= most;
  }
  return m;
}

/// How long the point takes to come round. Looked for at one pace after another, from paths
/// that cross the picture ten times a second to those that take ten minutes.
std::optional<Round> roundOf(const Track &track) {
  constexpr int SAMPLES = 1024, SHORTEST = 24, LONGEST = SAMPLES / 2;
  const double size = std::hypot(track.w, track.h);
  Place p[SAMPLES + 1];
  float travelled[SAMPLES + 1], step[SAMPLES + 1];
  std::optional<Round> near;
  for (double dt = 0.0015; dt < 2; dt *= 4) {
    float left = 1e9f, right = -1e9f, top = 1e9f, bottom = -1e9f;
    for (int j = 0; j <= SAMPLES; j++) {
      p[j] = track.at(j * dt);
      step[j] = j ? static_cast<float>(apart(p[j], p[j - 1])) : 0;
      travelled[j] = j ? travelled[j - 1] + step[j] : 0;
      left = std::min(left, p[j].x); right = std::max(right, p[j].x); top = std::min(top, p[j].y); bottom = std::max(bottom, p[j].y);
    }
    const double extent = std::hypot(right - left, bottom - top);
    if (extent < 1) continue; // it stands still, at this pace
    const double hair = 1e-4 * extent;

    // A repeat: everywhere on the path, the same place `lag` samples later.
    for (int lag = SHORTEST; lag <= LONGEST; lag++) {
      if (travelled[lag] > 4 * extent) break; // a round of so many turns would sound far above the voice's note
      int misses = 0; // where a path jumps, as a line that starts again at the left does
      const int most = 1 + (SAMPLES - lag) / 24;
      for (int j = 1; j + lag < SAMPLES && misses <= most; j++)
        misses += apart(p[j + lag], p[j]) > hair + std::min({step[j] + step[j + lag], step[j + 1] + step[j + lag + 1], static_cast<float>(size / 8)});
      if (misses > most) continue;
      double low = (lag - 1) * dt, high = (lag + 1) * dt;
      for (int k = 0; k < 32; k++) { const double a = low + (high - low) / 3, b = high - (high - low) / 3; if (missed(track, a, size / 50).sum < missed(track, b, size / 50).sum) high = b; else low = a; }
      const double seconds = (low + high) / 2;
      if (missed(track, seconds, 20 * hair).times <= JUMPS) return Round{seconds, true};
    }

    // No repeat. The nearest it comes to one: the same place and the same way on.
    if (near || travelled[LONGEST] < 1.8 * extent) continue;
    double best = 1e9;
    for (int lag = SHORTEST; lag <= LONGEST && travelled[lag] <= 6 * extent; lag++) {
      if (travelled[lag] < 1.8 * extent) continue;
      const double pace = std::max(1e-9, static_cast<double>(travelled[lag]) / lag);
      const Place on{p[lag + 1].x - p[lag].x - p[1].x + p[0].x, p[lag + 1].y - p[lag].y - p[1].y + p[0].y};
      const double off = apart(p[lag], p[0]) / extent + 0.2 * std::hypot(on.x, on.y) / pace + 0.05 * travelled[lag] / extent;
      if (off < best) { best = off; near = Round{lag * dt, false}; }
    }
    if (!near) near = Round{SHORTEST * dt, false}; // it jumps about: chance, for one
  }
  return near;
}
} // namespace

Loops::Loops(const Formula &x, const Formula &y, int w, int h) : places(static_cast<size_t>(ScanFormula::POINTS) * LENGTH) {
  std::optional<Round> round;
  for (int i = 0; i < ScanFormula::POINTS; i++) {
    const Track track{x, y, i, static_cast<double>(w), static_cast<double>(h)};
    Place *out = &places[static_cast<size_t>(i) * LENGTH];
    // Most paths take every point round in the same time.
    const bool same = round && round->closed && apart(track.at(0), track.at(round->seconds * 0.37)) > 1 && missed(track, round->seconds, 1e-3 * h).times <= JUMPS;
    if (!same) round = roundOf(track);
    if (!round) {
      const Place at = track.at(0);
      for (int k = 0; k < LENGTH; k++) { const double a = 2 * 3.141592653589793 * k / LENGTH; out[k] = {static_cast<float>(at.x + 0.25 * h * std::cos(a)), static_cast<float>(at.y + 0.25 * h * std::sin(a))}; }
      continue;
    }
    for (int k = 0; k < LENGTH; k++) out[k] = track.at(round->seconds * k / LENGTH);
    if (round->closed) continue;
    const Place end = track.at(round->seconds), start = out[0];
    for (int k = 0; k < LENGTH; k++) { const float part = static_cast<float>(k) / LENGTH; out[k].x -= part * (end.x - start.x); out[k].y -= part * (end.y - start.y); }
  }
}

// ---------- The voices ----------

Landscape::Landscape(double r) : rate(r), fft(SIZE), voices(MAX_VOICES), re(SIZE), im(SIZE), spare(2 * SIZE) {
  for (size_t i = 0; i < voices.size(); i++) {
    Voice &v = voices[i];
    v.now.resize(SIZE); v.before.resize(SIZE); v.re.resize(PARTIALS + 1); v.im.resize(PARTIALS + 1);
    v.phase = std::fmod(static_cast<double>(i) * 0.618034, 1) * SIZE; // loops alike would all peak together
  }
}

void Landscape::survey(Voice &v, const float *heights, const Loops::Place *loop, const LoopView &view, const Loops::Place &at) {
  const int w = static_cast<int>(view.w), h = static_cast<int>(view.h);
  for (int k = 0; k < SIZE; k++) {
    const auto [x, y] = view.place(loop[k], at);
    const int x0 = static_cast<int>(x), y0 = static_cast<int>(y), right = x0 + 1 < w, down = y0 + 1 < h ? w : 0;
    const float fx = x - static_cast<float>(x0), fy = y - static_cast<float>(y0), *p = heights + static_cast<ptrdiff_t>(y0) * w + x0;
    const float above = p[0] + (p[right] - p[0]) * fx, below = p[down] + (p[down + right] - p[down]) * fx;
    re[static_cast<size_t>(k)] = above + (below - above) * fy;
  }
  double sum = 0;
  for (const float x : re) sum += x;
  for (float &x : re) x -= static_cast<float>(sum / SIZE); // level ground leaves nothing at all
  std::fill(im.begin(), im.end(), 0.0f);
  fft.run(re.data(), im.data(), spare.data());
  for (size_t k = 1; k <= PARTIALS; k++) { v.re[k] = re[k] / SIZE; v.im[k] = im[k] / SIZE; }
}

void Landscape::draw(Voice &v, double hz, double smooth, int fade) {
  // What plays now, halfway between two tables or not, is what the new one fades in over.
  const float mix = v.length > 0 ? static_cast<float>(v.faded) / static_cast<float>(v.length) : 1;
  for (size_t k = 0; k < SIZE; k++) v.before[k] += (v.now[k] - v.before[k]) * mix;
  // With room for a glide to rise a quarter before the next table.
  const int count = v.partials = std::clamp(static_cast<int>(rate / 2 / (1.25 * std::max(hz, 1.0))), 1, PARTIALS);
  std::fill(re.begin(), re.end(), 0.0f);
  std::fill(im.begin(), im.end(), 0.0f);
  const double reach = PARTIALS * std::pow(2, -8 * smooth); // the partial that Smooth leaves a third of
  double power = 0;
  for (int k = 1; k <= count; k++) {
    // The last quarter falls away, or the wave would ring at its edges.
    const double edge = count > 8 && k > count * 3 / 4 ? 0.5 + 0.5 * std::cos(3.141592653589793 * (k - count * 0.75) / (count * 0.25 + 1)) : 1;
    const double part = edge * (smooth > 0 ? std::exp(-(k / reach) * (k / reach)) : 1);
    const auto n = static_cast<size_t>(k);
    re[n] = static_cast<float>(v.re[n] * part); im[n] = static_cast<float>(v.im[n] * part);
    power += 2 * (static_cast<double>(re[n]) * re[n] + static_cast<double>(im[n]) * im[n]);
    re[SIZE - n] = re[n]; im[SIZE - n] = -im[n];
  }
  fft.run(im.data(), re.data(), spare.data()); // the way back
  // As loud as a sine, whatever the picture's contrast, until there is next to none: level ground is silent.
  constexpr double FLAT = 0.015, LOUDEST = 1.8;
  float peak = 0;
  for (const float x : re) peak = std::max(peak, std::fabs(x));
  const auto gain = static_cast<float>(std::min(0.70710678 / std::sqrt(power + FLAT * FLAT), LOUDEST / std::max(1e-6f, peak)));
  for (size_t k = 0; k < SIZE; k++) v.now[k] = re[k] * gain;
  if (!v.made) { std::fill(v.before.begin(), v.before.end(), 0.0f); fade = BLOCK; }
  v.made = true;
  v.faded = 0;
  v.length = fade;
}

void Landscape::look(Sample from, const float *heights, const Loops &loops, const LoopView &view, const Loops::Place *at, const double *hz, int count) {
  if (view.w < 1 || view.h < 1) return;
  const int every = MAX_VOICES / count; // the scan's: fewer voices take every fourth or second place
  for (int i = 0; i < count; i++) {
    Voice &v = voices[static_cast<size_t>(i)];
    const bool due = !v.made || (from / BLOCK + i) % EVERY == 0;
    if (due) { survey(v, heights, loops.of(i * every), view, at[i]); draw(v, hz[i], view.smooth, EVERY * BLOCK); }
    else if (hz[i] * v.partials > rate / 2) draw(v, hz[i], view.smooth, BLOCK);
  }
}

void Landscape::fill(int voice, float *out, const float *hz, int n) {
  Voice &v = voices[static_cast<size_t>(voice)];
  if (!v.made) { std::fill(out, out + n, 0.0f); return; }
  constexpr unsigned MASK = SIZE - 1;
  const double step = SIZE / rate;
  const float part = 1 / static_cast<float>(v.length), *now = v.now.data(), *before = v.before.data();
  for (int k = 0; k < n; k++) {
    const auto i = static_cast<unsigned>(v.phase);
    const auto f = static_cast<float>(v.phase - i);
    const float share = v.faded < v.length ? static_cast<float>(v.faded++) * part : 1;
    const auto at = [&](unsigned j) { return before[j & MASK] + (now[j & MASK] - before[j & MASK]) * share; };
    const float a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2); // a curve through four points
    out[k] = b + 0.5f * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
    v.phase += hz[k] * step;
    while (v.phase >= SIZE) v.phase -= SIZE;
  }
}

} // namespace chroma
