#include "score.hpp"
#include "pitch.hpp"

namespace chroma {
namespace {
constexpr double TURN = 6.283185307179586;
constexpr double LOUDEST = 0.205; // of one sine alone: what puts score mode at the level of the patches (check:native-score)
constexpr double STAND_OUT = 0.75; // with Detail all the way up, a row brighter than those around by the rest of this, a quarter, is at its loudest
enum Direction { RIGHT, LEFT, BOTH };
/// How far a value goes towards another in one block, two thirds of the way in `seconds`.
double part(double seconds, double rate) { return 1 - std::exp(-BLOCK / (seconds * rate)); }
double light(const uint8_t *p) { return (0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]) / 255; }
} // namespace

Score::Score(double r) : rate(r) {
  // Started a golden section apart: sines that all start together would peak together.
  for (int i = 0; i < MAX_ROWS; i++) turn[i] = std::fmod(i * 0.6180339887498949, 1);
}

void Score::start(double seconds) {
  since = seconds;
  at = -1; // the side it starts from is known with the settings
  way = 1;
  reading = true;
}

double Score::seconds(const Settings &s) {
  const double asked = s.get(CHROMA_SCORE_TIME);
  if (!s.on(CHROMA_SCORE_SYNCED)) return asked;
  const double beat = 60 / s.get(CHROMA_BPM);
  return beat * std::exp2(std::max(0.0, std::round(std::log2(asked / beat))));
}

/// Which pitch each row has: evenly over the octaves, or the notes of the scale shared out evenly
/// among the rows. Rows that share a note share its sine, or they would cancel each other.
void Score::tune(const Settings &s) {
  const Tuning next{ROWS[s.choice(CHROMA_SCORE_ROWS)], s.choice(CHROMA_SCALE), s.choice(CHROMA_ROOT_NOTE), s.get(CHROMA_SCORE_LOW), s.get(CHROMA_SCORE_OCTAVES),
    s.get(CHROMA_LOUDNESS_CONTOUR), s.on(CHROMA_SCALE_LOCKED)};
  if (next == tuning) return;
  tuning = next;
  const int rows = next.rows;
  double notes[MAX_ROWS];
  int count = 0;
  if (next.locked) {
    const Scale &scale = SCALES[next.scale];
    const double lowest = 69 + 12 * std::log2(next.low / 440), highest = lowest + 12 * next.octaves;
    for (int midi = static_cast<int>(std::ceil(lowest - 1e-6)); midi <= highest + 1e-6 && count < MAX_ROWS; midi++)
      for (int k = 0; k < scale.count; k++) if ((scale.notes[k] + next.root) % 12 == ((midi % 12) + 12) % 12) { notes[count++] = 440 * std::exp2((midi - 69) / 12.0); break; }
    if (!count) notes[count++] = quantize(next.low, scale, next.root); // less than an octave may hold no note
  }
  sines = next.locked ? std::min(count, rows) : rows;
  for (int i = 0; i < sines; i++) {
    // With more notes than rows, the rows are spread over them.
    aim[i] = !next.locked ? next.low * std::exp2(next.octaves * i / (rows - 1)) : notes[count <= rows ? i : static_cast<int>((i + 0.5) * count / rows)];
    weight[i] = aim[i] < 0.45 * rate ? loudnessWeight(aim[i], next.contour) : 0;
  }
  for (int row = 0; row < rows; row++) sineOf[row] = std::min(sines - 1, (rows - 1 - row) * sines / rows);
}

/// How loud each sine is to be, by the picture under the playhead.
void Score::read(const Settings &s, const Sheet &sheet, double to[MAX_ROWS]) {
  const int rows = tuning.rows, w = sheet.w, h = sheet.h;
  const double x = std::clamp(at * w - 0.5, 0.0, w - 1.0);
  const int x0 = static_cast<int>(x), x1 = std::min(w - 1, x0 + 1);
  const double between = x - x0;
  const auto pixel = [&](int y) {
    const uint8_t *line = sheet.rgba + static_cast<size_t>(y) * static_cast<size_t>(w) * 4;
    return light(line + static_cast<size_t>(x0) * 4) * (1 - between) + light(line + static_cast<size_t>(x1) * 4) * between;
  };
  double bright[MAX_ROWS], sum[MAX_ROWS + 1];
  sum[0] = 0;
  for (int row = 0; row < rows; row++) { // all of the picture that the row covers, with the parts of pixels at its ends
    const double top = static_cast<double>(row) * h / rows, end = static_cast<double>(row + 1) * h / rows;
    double all = 0;
    for (int y = static_cast<int>(top); y < h && y < end; y++) all += pixel(y) * (std::min(end, y + 1.0) - std::max(top, static_cast<double>(y)));
    bright[row] = all / (end - top);
    sum[row + 1] = sum[row] + bright[row];
  }
  const double detail = s.get(CHROMA_SCORE_DETAIL), threshold = std::min(0.99, s.get(CHROMA_TRIGGER_THRESHOLD));
  const int near = rows / 12;
  double most[MAX_ROWS];
  std::fill(most, most + sines, 0.0);
  for (int row = 0; row < rows; row++) {
    // An even sky would be a wall of sound: detail takes away what the rows around have too.
    const int a = std::max(0, row - near), b = std::min(rows, row + near + 1);
    const double around = (sum[b] - sum[a] - bright[row]) / (b - a - 1);
    const double apart = std::min(1.0, (bright[row] - detail * around) / (1 - STAND_OUT * detail));
    const double left = std::max(0.0, (apart - threshold) / (1 - threshold)), loud = left * left;
    const int i = sineOf[row];
    if (loud > most[i]) { most[i] = loud; brightest[i] = row; }
  }
  for (int i = 0; i < sines; i++) to[i] = most[i] * weight[i];
}

/// What the next BLOCK plays: where the playhead is, and each sine's level and pitch.
void Score::plan(const Settings &s, const Sheet &sheet) {
  tune(s);
  double to[MAX_ROWS]{};
  const bool plays = reading && sheet.w > 0 && sheet.h > 0;
  const int direction = s.choice(CHROMA_SCORE_DIRECTION);
  if (reading) {
    if (at < 0) {
      const double round = direction == BOTH ? 2 : 1, there = std::fmod(since / seconds(s), round);
      at = direction == LEFT ? 1 - there : there > 1 ? 2 - there : there;
      way = there > 1 ? -1 : 1;
    }
    else {
      const double step = BLOCK / rate / seconds(s);
      if (direction != BOTH) way = direction == LEFT ? -1 : 1;
      at += way * step;
      if (direction == BOTH) { if (at > 1) { at = 2 - at; way = -1; } else if (at < 0) { at = -at; way = 1; } }
      else at -= std::floor(at);
      at = std::clamp(at, 0.0, 1.0);
    }
  }
  if (plays) read(s, sheet, to);
  const bool silent = !heard;
  const double up = part(0.006, rate), down = part(reading ? s.get(CHROMA_SCORE_FADE) : 0.1, rate), bend = part(0.03, rate);
  double power = 0;
  busy = 0;
  heard = false;
  for (int i = 0; i < MAX_ROWS; i++) {
    const double from = held[i];
    double next = from + (to[i] - from) * (to[i] > from ? up : down);
    if (next < 1e-5 && to[i] <= next) next = 0;
    level[i] = static_cast<float>(from);
    slope[i] = static_cast<float>((next - from) / BLOCK);
    held[i] = next;
    power += next * next;
    if (from == 0 && i < sines) hz[i] = aim[i]; // one that was silent starts at its pitch: only what is heard slides
    if (from == 0 && next == 0) continue;
    heard = true;
    busy = (i / LANES + 1) * LANES;
    if (i < sines) hz[i] = std::fabs(aim[i] / hz[i] - 1) < 1e-6 ? aim[i] : hz[i] + (aim[i] - hz[i]) * bend;
    // From the true phase in each block, so that no error adds up.
    const double turned = hz[i] / rate;
    re[i] = static_cast<float>(std::cos(TURN * turn[i])); im[i] = static_cast<float>(std::sin(TURN * turn[i]));
    if (hz[i] != stepped[i]) { stepped[i] = hz[i]; stepRe[i] = static_cast<float>(std::cos(TURN * turned)); stepIm[i] = static_cast<float>(std::sin(TURN * turned)); }
    turn[i] = std::fmod(turn[i] + turned * BLOCK, 1);
  }
  // Many bright rows are a little louder than one, not as much as they would add up to.
  const double wanted = LOUDEST * s.get(CHROMA_AMP_MOD) * (s.on(CHROMA_AUTO_LEVEL) ? std::pow(std::max(1.0, power), -0.4) : 0.25);
  gain = silent ? wanted : gain + (wanted - gain) * part(wanted < gain ? 0.015 : 0.25, rate);
  const double pan = ((at < 0 ? 0.5 : at) * 2 - 1) * s.get(CHROMA_SCORE_WIDTH), angle = (pan + 1) * TURN / 8;
  const double sides[2] = {std::cos(angle), std::sin(angle)};
  for (int c = 0; c < 2; c++) {
    // The playhead may jump from one side to the other: the sound follows within some milliseconds.
    side[c] = silent ? sides[c] : side[c] + (sides[c] - side[c]) * part(0.01, rate);
    const float next = static_cast<float>(gain * side[c]);
    if (silent) now[c] = next;
    rise[c] = (next - now[c]) / BLOCK;
  }
}

void Score::render(float *left, float *right, const Settings &s, const Sheet &sheet, Sample from, int n) {
  if (from % BLOCK == 0) plan(s, sheet);
  if (!heard) return;
  float sound[BLOCK]{};
  for (int i = 0; i < busy; i += LANES) {
    // Copies of their own, which the compiler can keep in registers and work on side by side.
    float l[LANES], up[LANES], c[LANES], d[LANES], x[LANES], y[LANES];
    std::copy_n(level + i, LANES, l); std::copy_n(slope + i, LANES, up); std::copy_n(re + i, LANES, c); std::copy_n(im + i, LANES, d);
    std::copy_n(stepRe + i, LANES, x); std::copy_n(stepIm + i, LANES, y);
    for (int k = 0; k < n; k++) {
      float one[LANES], turned[LANES];
      for (int j = 0; j < LANES; j++) one[j] = d[j] * l[j];
      for (int j = 0; j < LANES; j++) l[j] += up[j];
      for (int j = 0; j < LANES; j++) turned[j] = c[j] * x[j] - d[j] * y[j];
      for (int j = 0; j < LANES; j++) d[j] = c[j] * y[j] + d[j] * x[j];
      for (int j = 0; j < LANES; j++) c[j] = turned[j];
      sound[k] += ((one[0] + one[1]) + (one[2] + one[3])) + ((one[4] + one[5]) + (one[6] + one[7]));
    }
    std::copy_n(l, LANES, level + i); std::copy_n(c, LANES, re + i); std::copy_n(d, LANES, im + i);
  }
  for (int k = 0; k < n; k++) {
    left[k] += sound[k] * now[0]; right[k] += sound[k] * now[1];
    now[0] += rise[0]; now[1] += rise[1];
  }
}

int Score::peaks(Peak out[PEAKS]) const {
  if (!heard || !reading) return 0;
  const int apart = std::max(1, tuning.rows / 12);
  int rows[PEAKS], count = 0;
  while (count < PEAKS) {
    int best = -1;
    for (int i = 0; i < sines; i++) {
      if (held[i] < 0.02 || (best >= 0 && held[i] <= held[best])) continue;
      bool clear = true;
      for (int k = 0; k < count; k++) clear = clear && std::abs(rows[k] - brightest[i]) >= apart;
      if (clear) best = i;
    }
    if (best < 0) break;
    rows[count] = brightest[best];
    out[count++] = {(brightest[best] + 0.5) / tuning.rows, hz[best]};
  }
  return count;
}

} // namespace chroma
