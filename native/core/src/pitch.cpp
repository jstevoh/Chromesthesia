#include "pitch.hpp"
#include "rack_settings.hpp"
#include <algorithm>
#include <array>
#include <cmath>

namespace chroma {
namespace {

constexpr double PI = 3.141592653589793;
double wrap(double x) { return std::fmod(std::fmod(x, 1) + 1, 1); }
double jsRound(double x) { return std::floor(x + 0.5); }

// ---------- Colour ----------
double linearOf(double c) { c /= 255; return c <= 0.04045 ? c / 12.92 : std::pow((c + 0.055) / 1.055, 2.4); }
const std::array<double, 256> LINEAR = [] { std::array<double, 256> out{}; for (size_t c = 0; c < 256; c++) out[c] = linearOf(static_cast<double>(c)); return out; }();
/// A whole pixel is looked up; the mean of several is worked out.
double linear(double c) { const auto whole = static_cast<size_t>(c); return static_cast<double>(whole) == c && whole < 256 ? LINEAR[whole] : linearOf(c); }
struct Oklch { double L, C, h; };
Oklch oklch(double r, double g, double b) {
  const Lab c = oklab(r, g, b);
  double h = std::atan2(c.b, c.a) / (2 * PI);
  if (h < 0) h += 1;
  return {c.L, std::hypot(c.a, c.b), h};
}
struct Hsl { double h, s, l; };
Hsl hsl(double r, double g, double b) {
  r /= 255; g /= 255; b /= 255;
  const double most = std::max({r, g, b}), least = std::min({r, g, b}), l = (most + least) / 2;
  if (most == least) return {0, 0, l};
  const double d = most - least, s = l > 0.5 ? d / (2 - most - least) : d / (most + least);
  const double h = most == r ? (g - b) / d + (g < b ? 6 : 0) : most == g ? (b - r) / d + 2 : (r - g) / d + 4;
  return {h / 6, s, l};
}
constexpr double CHROMA_LO = 0.02, CHROMA_HI = 0.07, CHROMA_MAX = 0.32;
double hueWeight(double C) { const double x = std::clamp((C - CHROMA_LO) / (CHROMA_HI - CHROMA_LO), 0.0, 1.0); return x * x * (3 - 2 * x); }
/// Signed shortest way from a to b round the circle.
double circDiff(double a, double b) { return std::fmod(std::fmod(b - a, 1) + 1.5, 1) - 0.5; }

// ---------- Colour wheels ----------
struct Spot { double degrees, note; };
constexpr Spot NEWTON[] = {{0, 2}, {30, 4}, {60, 5}, {120, 7}, {210, 9}, {240, 11}, {275, 0}};
constexpr Spot SCRIABIN[] = {{0, 0}, {30, 7}, {60, 2}, {120, 9}, {190, 4}, {215, 11}, {240, 6}, {270, 1}, {300, 8}, {335, 5}};
constexpr double HARBISSON_RED = 5;
double gap(double a, double b) { return std::fabs(std::fmod(std::fmod(a - b, 360) + 540, 360) - 180); }
template <size_t N> double nearest(const Spot (&spots)[N], double degrees) {
  const Spot *best = spots;
  for (const Spot &s : spots) if (gap(s.degrees, degrees) < gap(best->degrees, degrees)) best = &s;
  return best->note;
}
/// OKLab's hues among the pure screen colours, a degree apart.
const std::array<int, 360> &named() {
  static const std::array<int, 360> table = [] {
    std::array<double, 360> pure{};
    for (int d = 0; d < 360; d++) {
      const auto c = [&](double n) { const double k = std::fmod(n + d / 30.0, 12); return 255 * (0.5 - 0.5 * std::max(-1.0, std::min({k - 3, 9 - k, 1.0}))); };
      pure[static_cast<size_t>(d)] = oklch(c(0), c(8), c(4)).h * 360;
    }
    std::array<int, 360> out{};
    for (int h = 0; h < 360; h++) {
      size_t best = 0;
      for (size_t d = 0; d < 360; d++) if (gap(pure[d], h) < gap(pure[best], h)) best = d;
      out[static_cast<size_t>(h)] = static_cast<int>(best);
    }
    return out;
  }();
  return table;
}
[[maybe_unused]] const auto &NAMED = named(); // made at load, never on the audio thread
double wheelNote(HueWheel wheel, double hue, ColourMode mode) {
  double degrees = wrap(hue) * 360;
  if (mode == ColourMode::oklab) {
    const double whole = std::floor(degrees);
    const auto lo = static_cast<size_t>(whole) % 360;
    const int a = named()[lo], step = (named()[(lo + 1) % 360] - a + 540) % 360 - 180;
    degrees = std::fmod(a + step * (degrees - whole) + 360, 360);
  }
  if (wheel == HueWheel::harbisson) return std::fmod(HARBISSON_RED + degrees / 30, 12);
  return wheel == HueWheel::newton ? nearest(NEWTON, degrees) : nearest(SCRIABIN, degrees);
}

// ---------- Pitch ----------
double midiOf(double hz) { return 69 + 12 * std::log2(hz / 440); }
double restingPitch(PitchMode mode, int i, int n, double base, double range) {
  if (mode == PitchMode::linear || n < 2) return base + (n - i) * (range / n);
  if (mode == PitchMode::picture) return std::sqrt(base * (base + range));
  const double bottom = base + range / n, top = base + range;
  return bottom * std::pow(top / bottom, static_cast<double>(n - 1 - i) / (n - 1));
}
constexpr double HUE_WINDOW = 12;
double noteOffset(double note, double hz, std::optional<double> previous) {
  const double target = note - midiOf(hz);
  double o = target + 12 * jsRound((previous.value_or(0) - target) / 12);
  if (o > HUE_WINDOW) o -= 12;
  if (o < -HUE_WINDOW) o += 12;
  return o;
}
constexpr double LOWEST = 65, HIGHEST = 2100, HUE_REACH = 7;
double bandSemis(int count, double base, double range) {
  if (count < 2) return 12 * std::log2(HIGHEST / LOWEST); // one voice has it all
  const double top = restingPitch(PitchMode::octaves, 0, FULL, base, range), bottom = restingPitch(PitchMode::octaves, FULL - 1, FULL, base, range);
  const double widest = 12 * std::log2(HIGHEST / LOWEST) / (count - 1);
  const double band = count < 4 ? 18 : count <= 8 ? (36 + (count - 4) * 13 / 4.0) / (count - 1) : 49.0 / (count - 1);
  return std::min(widest, std::max(band, 12 * std::log2(top / bottom) / (count - 1)));
}
double bandCentre(int k, int count, double base, double range) {
  const double top = restingPitch(PitchMode::octaves, 0, FULL, base, range), bottom = restingPitch(PitchMode::octaves, FULL - 1, FULL, base, range);
  const double step = bandSemis(count, base, range), reach = std::pow(2, step * (count - 1) / 24);
  const double middle = std::max(LOWEST * reach, std::min(HIGHEST / reach, std::sqrt(top * bottom)));
  return middle * std::pow(2, ((count - 1) / 2.0 - k) * step / 12);
}

// ---------- Loudness: ISO 226:2003, table 1 ----------
constexpr int ISO = 29;
constexpr double ISO_F[ISO] = {20, 25, 31.5, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500};
constexpr double ISO_AF[ISO] = {0.532, 0.506, 0.480, 0.455, 0.432, 0.409, 0.387, 0.367, 0.349, 0.330, 0.315, 0.301, 0.288, 0.276, 0.267, 0.259, 0.253, 0.250, 0.246, 0.244, 0.243, 0.243, 0.243, 0.242, 0.242, 0.245, 0.254, 0.271, 0.301};
constexpr double ISO_LU[ISO] = {-31.6, -27.2, -23.0, -19.1, -15.9, -13.0, -10.3, -8.1, -6.2, -4.5, -3.1, -2.0, -1.1, -0.4, 0.0, 0.3, 0.5, 0.0, -2.7, -4.1, -1.0, 1.7, 2.5, 1.2, -2.1, -7.1, -11.2, -10.7, -3.1};
constexpr double ISO_TF[ISO] = {78.5, 68.7, 59.5, 51.1, 44.0, 37.5, 31.5, 26.5, 22.1, 17.9, 14.4, 11.4, 8.6, 6.2, 4.4, 3.0, 2.2, 2.4, 3.5, 1.7, -1.3, -4.2, -6.0, -5.4, -1.5, 6.0, 12.6, 13.9, 12.3};
const std::array<double, ISO> CONTOUR = [] {
  std::array<double, ISO> out{};
  for (size_t k = 0; k < ISO; k++) {
    const double af = ISO_AF[k], a = 4.47e-3 * (std::pow(10, 0.025 * 60) - 1.15) + std::pow(0.4 * std::pow(10, (ISO_TF[k] + ISO_LU[k]) / 10 - 9), af);
    out[k] = 10 / af * std::log10(a) - ISO_LU[k] + 94 - 60;
  }
  return out;
}();
double contourDb(double hz) {
  if (!(hz > ISO_F[0])) return CONTOUR[0];
  if (hz >= ISO_F[ISO - 1]) return CONTOUR[ISO - 1];
  size_t k = 0;
  while (ISO_F[k + 1] < hz) k++;
  return CONTOUR[k] + (CONTOUR[k + 1] - CONTOUR[k]) * std::log(hz / ISO_F[k]) / std::log(ISO_F[k + 1] / ISO_F[k]);
}

} // namespace

const Scale SCALES[SCALE_COUNT] = {
  {"Chromatic", 12, {0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11}},
  {"Major", 7, {0, 2, 4, 5, 7, 9, 11}},
  {"Minor", 7, {0, 2, 3, 5, 7, 8, 10}},
  {"Pentatonic Major", 5, {0, 2, 4, 7, 9}},
  {"Pentatonic Minor", 5, {0, 3, 5, 7, 10}},
  {"Blues", 6, {0, 3, 5, 6, 7, 10}},
  {"Dorian", 7, {0, 2, 3, 5, 7, 9, 10}},
  {"Phrygian", 7, {0, 1, 3, 5, 7, 8, 10}},
  {"Lydian", 7, {0, 2, 4, 6, 7, 9, 11}},
  {"Mixolydian", 7, {0, 2, 4, 5, 7, 9, 10}},
  {"Aeolian", 7, {0, 2, 3, 5, 7, 8, 10}},
  {"Locrian", 7, {0, 1, 3, 5, 6, 8, 10}},
  {"Diminished", 8, {0, 2, 3, 5, 6, 8, 9, 11}},
};

double quantize(double hz, const Scale &scale, int root) {
  if (!(hz > 0)) return hz;
  int notes[12];
  for (int k = 0; k < scale.count; k++) notes[k] = (scale.notes[k] + root) % 12;
  std::sort(notes, notes + scale.count); // the order settles which way a note midway goes
  const double midi = midiOf(hz), octave = std::floor(midi / 12), within = midi - octave * 12;
  double best = notes[0], least = INFINITY;
  for (int k = 0; k < scale.count; k++)
    for (const int c : {notes[k] - 12, notes[k], notes[k] + 12}) {
      const double d = std::fabs(within - c);
      if (d < least - 1e-6) { least = d; best = c; }
    }
  return 440 * std::pow(2, (octave * 12 + best - 69) / 12);
}

Lab oklab(double r, double g, double b) {
  const double R = linear(r), G = linear(g), B = linear(b);
  const double l = std::cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const double m = std::cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const double s = std::cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const double L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
  const double A = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
  const double Bb = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
  return {L, A, Bb};
}
double hslHue(double r, double g, double b) { return hsl(r, g, b).h; }

Colour readColour(double r, double g, double b, ColourMode mode, std::optional<double> previous) {
  if (mode == ColourMode::hsl) {
    const Hsl c = hsl(r, g, b);
    return {(r + g + b) / (3 * 255), c.h, c.s, c.l, true};
  }
  const Oklch c = oklch(r, g, b);
  const double w = hueWeight(c.C), luma = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  const double saturation = std::min(1.0, c.C / CHROMA_MAX), lightness = std::clamp(c.L, 0.0, 1.0);
  if (!previous && w == 0) return {luma, 0, saturation, lightness, false};
  const double base = previous.value_or(c.h);
  return {luma, wrap(base + w * circDiff(base, c.h)), saturation, lightness, true};
}

Pitch pitchOf(const PitchAsk &p) {
  const auto hueNote = [&] { return p.wheel == HueWheel::even ? p.root + p.trait * 12 : wheelNote(p.wheel, p.trait, p.colours); };
  const auto at = [](double f0, double semis) { return f0 * std::pow(2, semis / 12); };
  if (p.count >= FULL || (p.mode == PitchMode::picture && !p.traitIsHue)) {
    const double f0 = restingPitch(p.mode, p.voice, p.count, p.baseFreq, p.freqRange);
    if (p.mode == PitchMode::linear) return {f0 + p.trait * p.freqMod, {}};
    if (p.mode == PitchMode::picture && !p.traitIsHue) return {p.baseFreq * std::pow((p.baseFreq + p.freqRange) / p.baseFreq, p.trait), {}};
    const double offset = !p.traitIsHue ? p.trait * p.semis : !p.hasHue ? p.previousOffset.value_or(0) : noteOffset(hueNote(), f0, p.previousOffset);
    return {at(f0, offset), offset};
  }
  const double f0 = bandCentre(p.voice, p.count, p.baseFreq, p.freqRange);
  if (p.traitIsHue && p.mode != PitchMode::linear) {
    if (!p.hasHue) return {at(f0, p.previousOffset.value_or(0)), p.previousOffset};
    double offset = noteOffset(hueNote(), f0, p.previousOffset);
    if (offset > HUE_REACH) offset -= 12;
    if (offset < -HUE_REACH) offset += 12;
    return {at(f0, offset), offset};
  }
  const double asked = p.mode == PitchMode::linear ? 12 * std::log2(1 + p.freqMod / f0) : p.semis;
  const double offset = (p.trait - 0.5) * std::min(asked, bandSemis(p.count, p.baseFreq, p.freqRange));
  return {at(f0, offset), offset};
}

double pathPlace(int k, int count) {
  if (count >= FULL) return static_cast<double>(k) * FULL / count;
  return count == 4 || count == 8 ? k * FULL / count : std::ceil((k + 0.5) * FULL / count) - 1;
}
double unisonCents(int i, int n) { return n < 2 ? 0 : (i * (n % 7 ? 7 : 5) % n - (n - 1) / 2.0) * 16 / (n - 1); }
int rackVoiceOf(int k, int count) {
  if (count <= FULL) {
    if (k >= FULL) return k;
    const int bass = count < 2 ? 0 : std::max(1, count - BED_FROM);
    return k >= count ? k - bass : k < count - bass ? k : FULL - count + k;
  }
  // A quarter of them play the bass. The instrument has 0 to 11 and 16 to 27.
  const int bass = count / 4, lead = count - bass, more = MAX_VOICES - FULL + BED_FROM - 4;
  if (k < lead) return k < BED_FROM ? k : k + 4;
  if (k < count) return k - lead < 4 ? BED_FROM + k - lead : more + k - lead;
  const int left = k - count, room = more - lead;
  return left < room ? lead + 4 + left : more + bass + left - room;
}
double filterOctaves(int k, int count) {
  constexpr double BRIGHTER[] = {0.2, -0.35, 0.4, -0.15};
  return count >= FULL ? 0 : BRIGHTER[k % 4];
}

double loudnessWeight(double hz, double amount) { return std::pow(10, std::clamp(contourDb(hz) * amount, -6.0, 12.0) / 20); }
double voiceCountGain(int sounding, bool autoLevel) { return autoLevel ? 0.6 / std::sqrt(std::max(1, sounding)) : 2.5 / 16; }
double fixedLevelLift(int count) { return std::sqrt(static_cast<double>(FULL) / count); }

} // namespace chroma
