#include "colours.hpp"
#include <array>
#include <utility>

namespace chroma {
namespace {
constexpr double PI = 3.141592653589793;
constexpr int ACROSS = 64, DOWN = 48; // the places looked at

// ---------- Instruments ----------
// Their brightness stays within an octave of each other, so that the register a colour has is
// always heard: a low reed never sounds higher than the flute above it.
struct Recipe { const char *name; double hue; double partials[TONE_PARTIALS]; }; // hue in OKLab's degrees, -1 for greys
constexpr Recipe RECIPES[INSTRUMENTS] = {
  {"Reed", 29, {1, 0.75, 0.6, 0.42, 0.3, 0.2, 0.13, 0.08}},
  {"Strings", 90, {1, 0.55, 0.3, 0.26, 0.14, 0.12, 0.06, 0.05}},
  {"Organ", 142, {1, 0.75, 0, 0.4, 0, 0, 0, 0.16}},
  {"Flute", 255, {1, 0.45, 0.2, 0.08}},
  {"Glass", 325, {1, 0, 0, 0.42, 0, 0, 0, 0, 0, 0.12}},
  {"Clarinet", -1, {1, 0.04, 0.55, 0.04, 0.3, 0.03, 0.14, 0, 0.07}},
};
Partials evened(const double *p) {
  double power = 0;
  for (int k = 0; k < TONE_PARTIALS; k++) power += p[k] * p[k];
  Partials out{};
  for (int k = 0; k < TONE_PARTIALS; k++) out.of[k] = static_cast<float>(p[k] / std::sqrt(power));
  return out;
}

// ---------- The picture's colours ----------
/// Shade counts half: a red wall is one colour in light and in shadow.
double apart(const Lab &a, const Lab &b) {
  const double L = 0.5 * (a.L - b.L), A = a.a - b.a, B = a.b - b.b;
  return L * L + A * A + B * B;
}
struct Bin { Lab at; double r, g, b, many; };

/// The picture's colours, near ones counted together.
std::vector<Bin> gather(const std::vector<Lab> &labs, const std::vector<std::array<uint8_t, 3>> &rgb) {
  constexpr int SIDE = 24;
  std::vector<int> place(static_cast<size_t>(SIDE * SIDE * SIDE), -1);
  std::vector<Bin> bins;
  const auto step = [](double v, double lo, double hi) { return std::clamp(static_cast<int>((v - lo) / (hi - lo) * SIDE), 0, SIDE - 1); };
  for (size_t k = 0; k < labs.size(); k++) {
    const Lab &c = labs[k];
    if (lit(c) < 0.5) continue;
    int &at = place[static_cast<size_t>((step(c.L, 0, 1.0001) * SIDE + step(c.a, -0.3, 0.3)) * SIDE + step(c.b, -0.32, 0.28))];
    if (at < 0) { at = static_cast<int>(bins.size()); bins.push_back({}); }
    Bin &b = bins[static_cast<size_t>(at)];
    b.at.L += c.L; b.at.a += c.a; b.at.b += c.b; b.r += rgb[k][0]; b.g += rgb[k][1]; b.b += rgb[k][2]; b.many++;
  }
  for (Bin &b : bins) { b.at = {b.at.L / b.many, b.at.a / b.many, b.at.b / b.many}; }
  return bins;
}

int closest(const std::vector<Lab> &centres, const Lab &c) {
  int best = 0;
  for (int k = 1; k < static_cast<int>(centres.size()); k++) if (apart(centres[static_cast<size_t>(k)], c) < apart(centres[static_cast<size_t>(best)], c)) best = k;
  return best;
}

/// The colours to start from: the commonest, then each time the one that is common and unlike those before.
std::vector<Lab> start(const std::vector<Bin> &bins, int most) {
  std::vector<Lab> centres;
  while (static_cast<int>(centres.size()) < most) {
    const Bin *best = nullptr;
    double score = 0;
    for (const Bin &b : bins) {
      const double far = centres.empty() ? 1 : apart(centres[static_cast<size_t>(closest(centres, b.at))], b.at);
      if (far < 0.0016) continue; // the same colour, for the ear's purposes
      if (const double s = std::sqrt(b.many) * far; s > score) { score = s; best = &b; }
    }
    if (!best) break;
    centres.push_back(best->at);
  }
  return centres;
}

struct Found { Lab at; double r, g, b, many; int was; };
std::vector<Found> settle(const std::vector<Bin> &bins, std::vector<Lab> centres, bool follows) {
  std::vector<Found> out;
  for (int round = 0; round < 12; round++) {
    out.assign(centres.size(), Found{});
    for (const Bin &b : bins) {
      Found &f = out[static_cast<size_t>(closest(centres, b.at))];
      f.at.L += b.at.L * b.many; f.at.a += b.at.a * b.many; f.at.b += b.at.b * b.many; f.r += b.r; f.g += b.g; f.b += b.b; f.many += b.many;
    }
    double moved = 0;
    for (size_t k = 0; k < out.size(); k++) {
      Found &f = out[k];
      f.was = follows ? static_cast<int>(k) : -1;
      if (f.many == 0) { f.at = centres[k]; continue; }
      f.at = {f.at.L / f.many, f.at.a / f.many, f.at.b / f.many};
      f.r /= f.many; f.g /= f.many; f.b /= f.many;
      moved = std::max(moved, apart(f.at, centres[k]));
      centres[k] = f.at;
    }
    if (moved < 1e-7) break;
  }
  std::erase_if(out, [](const Found &f) { return f.many == 0; });
  return out;
}

double hueApart(double a, double b) { const double d = std::fabs(std::fmod(a - b, 360)); return std::min(d, 360 - d); }

/// A colour's hue chooses its instrument, so red is always the reed; of two reds the nearer one is.
void giveInstruments(Palette &p, const Palette &old, const int *was) {
  bool taken[INSTRUMENTS]{}, done[MOST_COLOURS]{};
  for (int n = 0; n < p.count; n++) {
    int who = -1, what = -1;
    double least = INFINITY;
    for (int c = 0; c < p.count; c++) if (!done[c]) for (int i = 0; i < INSTRUMENTS; i++) if (!taken[i]) {
      const Lab &at = p.of[c].at;
      const double strong = std::clamp((std::hypot(at.a, at.b) - 0.02) / 0.05, 0.0, 1.0), hue = std::atan2(at.b, at.a) * 180 / PI;
      double cost = RECIPES[i].hue < 0 ? strong : strong * hueApart(hue, RECIPES[i].hue) / 180 + (1 - strong);
      if (was[c] >= 0 && old.of[was[c]].instrument == i) cost -= 0.15; // a video's colours keep theirs
      if (cost < least - 1e-9) { least = cost; who = c; what = i; }
    }
    p.of[who].instrument = what;
    done[who] = taken[what] = true;
  }
}

/// A turn of a cosine.
const std::array<double, ACROSS> COSINES = [] { std::array<double, ACROSS> out{}; for (size_t x = 0; x < ACROSS; x++) out[x] = std::cos(2 * PI * static_cast<double>(x) / ACROSS); return out; }();
/// A row's light across the picture, as one turn of a wave: how strong each of its partials is.
Partials rowTone(const std::vector<Lab> &labs, int row, const Partials &plain) {
  double p[TONE_PARTIALS]{}, rest = 0;
  for (int k = 0; k < TONE_PARTIALS; k++) {
    double c = 0, s = 0;
    for (int x = 0; x < ACROSS; x++) {
      const auto turn = static_cast<size_t>((k + 1) * x);
      const double L = labs[static_cast<size_t>(row * ACROSS + x)].L;
      c += L * COSINES[turn % ACROSS]; s += L * COSINES[(turn + ACROSS * 3 / 4) % ACROSS];
    }
    p[k] = std::hypot(c, s) / ACROSS;
    if (k) rest += p[k] * p[k];
  }
  if (p[0] * p[0] + rest < 1e-5) return plain; // an even row has no wave
  p[0] = std::max(p[0], std::sqrt(rest)); // the note itself is never lost among its partials
  return evened(p);
}

Palette paletteOf(const std::vector<Bin> &bins, const std::vector<Lab> &labs, int most, const Palette &old, bool follows) {
  std::vector<Found> found;
  bool kept = false;
  if (follows && old.count) {
    std::vector<Lab> centres;
    for (int k = 0; k < old.count; k++) centres.push_back(old.of[k].at);
    // A colour that came into the frame takes a place that is free.
    if (old.count < most) for (const Lab &c : start(bins, most)) if (static_cast<int>(centres.size()) < most && apart(centres[static_cast<size_t>(closest(centres, c))], c) > 0.01) centres.push_back(c);
    found = settle(bins, centres, true);
    const std::vector<Found> anew = settle(bins, start(bins, most), false);
    const auto miss = [&](const std::vector<Found> &all) {
      double sum = 0;
      for (const Bin &b : bins) { double least = INFINITY; for (const Found &f : all) least = std::min(least, apart(f.at, b.at)); sum += least * b.many; }
      return sum;
    };
    kept = miss(found) <= 1.3 * miss(anew) + 0.0005 * static_cast<double>(labs.size());
    if (kept) for (Found &f : found) { if (f.was >= old.count) f.was = -1; } else found = anew;
  } else found = settle(bins, start(bins, most), false);

  // From dark to light. In a video two change places only once one is clearly lighter.
  const auto light = [](const Found &f) { return f.at.L + 0.02 * f.at.a + 0.01 * f.at.b; };
  if (!kept) std::stable_sort(found.begin(), found.end(), [&](const Found &x, const Found &y) { return light(x) < light(y); });
  else for (size_t n = 0; n < found.size(); n++) for (size_t k = 1; k < found.size(); k++) {
    const bool both = found[k].was >= 0 && found[k - 1].was >= 0;
    if (light(found[k - 1]) > light(found[k]) + (both ? 0.04 : 0)) std::swap(found[k - 1], found[k]);
  }
  Palette p;
  int was[MOST_COLOURS]{};
  p.count = static_cast<int>(found.size());
  std::vector<Lab> centres;
  for (int k = 0; k < p.count; k++) {
    const Found &f = found[static_cast<size_t>(k)];
    p.of[k].at = f.at; p.of[k].r = f.r; p.of[k].g = f.g; p.of[k].b = f.b;
    p.of[k].share = f.many / static_cast<double>(labs.size());
    was[k] = f.was;
    centres.push_back(f.at);
  }
  giveInstruments(p, old, was);

  if (!p.count) return p;
  int many[MOST_COLOURS][DOWN]{};
  for (int y = 0; y < DOWN; y++) for (int x = 0; x < ACROSS; x++)
    if (const Lab &c = labs[static_cast<size_t>(y * ACROSS + x)]; lit(c) >= 0.5) many[closest(centres, c)][y]++;
  for (int k = 0; k < p.count; k++) p.of[k].row = rowTone(labs, static_cast<int>(std::max_element(many[k], many[k] + DOWN) - many[k]), INSTRUMENT_TONES[p.of[k].instrument]);
  return p;
}
} // namespace

const char *const INSTRUMENT_NAMES[INSTRUMENTS] = {RECIPES[0].name, RECIPES[1].name, RECIPES[2].name, RECIPES[3].name, RECIPES[4].name, RECIPES[5].name};
const Partials INSTRUMENT_TONES[INSTRUMENTS] = {evened(RECIPES[0].partials), evened(RECIPES[1].partials), evened(RECIPES[2].partials), evened(RECIPES[3].partials), evened(RECIPES[4].partials), evened(RECIPES[5].partials)};

const Palettes &PaletteMaker::read(const uint8_t *rgba, int w, int h) {
  std::vector<Lab> labs;
  std::vector<std::array<uint8_t, 3>> rgb;
  labs.reserve(static_cast<size_t>(ACROSS * DOWN));
  rgb.reserve(static_cast<size_t>(ACROSS * DOWN));
  for (int y = 0; y < DOWN; y++) for (int x = 0; x < ACROSS; x++) {
    const size_t px = static_cast<size_t>((2 * x + 1) * static_cast<int64_t>(w) / (2 * ACROSS)), py = static_cast<size_t>((2 * y + 1) * static_cast<int64_t>(h) / (2 * DOWN));
    const uint8_t *p = rgba + (py * static_cast<size_t>(w) + px) * 4;
    rgb.push_back({p[0], p[1], p[2]});
    labs.push_back(oklab(p[0], p[1], p[2]));
  }
  double changed = 1;
  if (before.size() == labs.size()) {
    changed = 0;
    for (size_t k = 0; k < labs.size(); k++) changed += std::sqrt(apart(labs[k], before[k]));
    changed /= static_cast<double>(labs.size());
  }
  const std::vector<Bin> bins = gather(labs, rgb);
  for (int k = 0; k < MOST_COLOURS - FEWEST_COLOURS + 1; k++) palettes.of[k] = paletteOf(bins, labs, FEWEST_COLOURS + k, palettes.of[k], changed < 0.06);
  before = std::move(labs);
  return palettes;
}

double lit(const Lab &c) { const double x = std::clamp((c.L - 0.2) / 0.08, 0.0, 1.0); return x * x * (3 - 2 * x); }

int Palette::nearest(const Lab &c, int had) const {
  int best = 0;
  for (int k = 1; k < count; k++) if (apart(of[k].at, c) < apart(of[best].at, c)) best = k;
  return had >= 0 && had < count && apart(of[had].at, c) < 1.5 * apart(of[best].at, c) + 1e-6 ? had : best;
}

double colourPitch(int place, int count, double spread, double base, double range, double trait) {
  constexpr double LOWEST = 55, HIGHEST = 3520; // six octaves: six colours have one each
  const double step = count > 1 ? std::min(12 * spread, 60.0 / (count - 1)) : 0, reach = std::pow(2, (step * (count - 1) + 12) / 24);
  const double middle = std::max(LOWEST * reach, std::min(HIGHEST / reach, std::sqrt(base * (base + range))));
  return middle * std::pow(2, ((place - (count - 1) / 2.0) * step + (trait - 0.5) * 12) / 12);
}

void Tone::fill(float *out, const float *hz, Sample from, int n) {
  constexpr double LEVEL = 1.25; // 2 dB: as loud as Points, over five patches and the demo pictures
  const float share = static_cast<float>((1 - std::exp(-STEP / (0.015 * rate))) / STEP);
  for (int k = 0; k < n; k++) {
    if ((from + k) % STEP == 0) for (int p = 0; p < TONE_PARTIALS; p++) move[p] = (to.of[p] * fits(p, hz[k]) - now[p]) * share;
    // Clenshaw's sum of the partials' sines, from one sine and one cosine.
    const double turn = 2 * PI * phase, twice = 2 * std::cos(turn);
    double b1 = 0, b2 = 0;
    for (int p = TONE_PARTIALS - 1; p >= 0; p--) {
      const double b = static_cast<double>(now[p]) + twice * b1 - b2;
      b2 = b1; b1 = b;
    }
    for (int p = 0; p < TONE_PARTIALS; p++) now[p] += move[p];
    out[k] = static_cast<float>(LEVEL * b1 * std::sin(turn));
    phase += hz[k] / rate;
    phase -= std::floor(phase);
  }
}

} // namespace chroma
