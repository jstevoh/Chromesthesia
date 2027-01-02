// Deterministic fuzzer for the C sound engine (chroma_core.h), driven from one thread.
// Usage: stress <seed> <seconds> [formulas.txt]
#include "chroma_core.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <limits>
#include <random>
#include <string>
#include <vector>

namespace {

constexpr const char *CALL_NAMES[] = {
  "chroma_create", "chroma_destroy", "chroma_param_count", "chroma_param_info",
  "chroma_param_choice", "chroma_scale_notes", "chroma_effect_slider", "chroma_set",
  "chroma_get", "chroma_begin", "chroma_end", "chroma_set_formula",
  "chroma_is_formula", "chroma_set_picture", "chroma_set_frame", "chroma_input_create",
  "chroma_input_release", "chroma_input_write", "chroma_set_input", "chroma_set_input_level",
  "chroma_bus_delay", "chroma_set_playing", "chroma_host", "chroma_midi",
  "chroma_song", "chroma_follow_clock", "chroma_hear_clock", "chroma_clock_tempo",
  "chroma_send_clock", "chroma_render", "chroma_read_colours", "chroma_render_at",
  "chroma_send_midi", "chroma_take_midi", "chroma_read", "chroma_loop",
  "chroma_step", "chroma_play_step", "chroma_playhead", "chroma_meter",
  "chroma_shrink", "chroma_expose", "chroma_trace",
};

enum CallId {
  C_create, C_destroy, C_param_count, C_param_info,
  C_param_choice, C_scale_notes, C_effect_slider, C_set,
  C_get, C_begin, C_end, C_set_formula,
  C_is_formula, C_set_picture, C_set_frame, C_input_create,
  C_input_release, C_input_write, C_set_input, C_set_input_level,
  C_bus_delay, C_set_playing, C_host, C_midi,
  C_song, C_follow_clock, C_hear_clock, C_clock_tempo,
  C_send_clock, C_render, C_read_colours, C_render_at,
  C_send_midi, C_take_midi, C_read, C_loop,
  C_step, C_play_step, C_playhead, C_meter,
  C_shrink, C_expose, C_trace,
  C_COUNT
};

constexpr double RATES[] = {22050, 44100, 48000, 96000};
constexpr int PIC_SIZES[][2] = {
  {1, 1}, {1, 3}, {4, 1}, {8, 8}, {17, 13}, {32, 24},
  {64, 48}, {128, 72}, {160, 90}, {320, 180}, {640, 360},
};
constexpr const char *BROKEN_FORMULAS[] = {
  "", "   ", "(", "w *", "1 +", "2 ^ 3", "sin(t)", "Math.nope(1)", "Math.sin",
  "Math.pow(1)", "Math.max()", "1 / 0", "0 / 0", "Math.sqrt(-1)", "Math.log(0)",
  "Math.pow(10, 400)", "Math.tan(t * 1e9) * 1e20", "1e308 * 10", "1;2", "t ++ 1",
  "1.2.3", "0x10", "w / (i - i)", "Math.sin(1 / 0)", "-1 / 0", "((((((((((1))))))))))",
  "(((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((1)))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))",
  "é",
};
constexpr const char *FALLBACK_FORMULAS[] = {
  "(t * 500) % w", "(i / n) * h",
  "w/2 + Math.cos(t + i*0.2) * (h/3)", "h/2 + Math.sin(t + i*0.2) * (h/3)",
  "w/2 + Math.tan(t) * 10", "Math.random() * w",
};

struct Rng {
  std::mt19937_64 g;
  explicit Rng(uint64_t seed) : g(seed) {}
  // Not the library's distributions: each library has its own, and a seed that fails on GitHub must fail on a Mac.
  double unit() { return static_cast<double>(g() >> 11) * 0x1p-53; }
  double real(double lo, double hi) { return lo + (hi - lo) * unit(); }
  int pick(int lo, int hi) { return lo + static_cast<int>(g() % (static_cast<uint64_t>(hi - lo) + 1)); }
  bool chance(double p) { return unit() < p; }
};

struct State {
  std::array<uint64_t, C_COUNT> calls{};
  std::vector<ChromaParamInfo> params;
  std::vector<uint64_t> paramSets;
  std::vector<std::string> goodFormulas;
  ChromaEngine *engine = nullptr;
  ChromaInput *input = nullptr;
  double rate = 48000;
  double inputRate = 48000;
  int engines = 0;
  int64_t totalFrames = 0;
  double totalSeconds = 0;
  double engineSeconds = 0;
  double filmSeconds = 0;
  double clockSeconds = 0;
  double clockStep = 60.0 / (120.0 * 24.0);
  int clockBurst = 0;
  double hostTempo = 120;
  double hostBeat = 0;
  bool hostMoving = false;
  bool hostActive = false;
  bool playing = false;
  int picW = 64, picH = 48;
  std::vector<uint8_t> pixels;
  std::vector<float> left, right, inL, inR;
  std::vector<ChromaMidi> midiBuf;
  std::vector<float> loopBuf;
  uint64_t seed = 0;

  void hit(CallId c) { calls[c]++; }
};

std::vector<std::string> loadFormulas(const char *path) {
  std::vector<std::string> out;
  if (path) {
    std::ifstream in(path);
    if (!in) { std::fprintf(stderr, "cannot open formulas file: %s\n", path); std::exit(2); }
    for (std::string line; std::getline(in, line);) {
      if (!line.empty() && line.back() == '\r') line.pop_back();
      if (!line.empty()) out.push_back(line);
    }
  }
  if (out.empty()) for (const char *f : FALLBACK_FORMULAS) out.emplace_back(f);
  return out;
}

void fillPicture(std::vector<uint8_t> &buf, int w, int h, int style, Rng &rng) {
  buf.resize(static_cast<size_t>(w) * static_cast<size_t>(h) * 4);
  const int phase = rng.pick(0, 255);
  const int freq = rng.pick(1, 17);
  for (int y = 0; y < h; y++) {
    for (int x = 0; x < w; x++) {
      uint8_t r = 0, g = 0, b = 0;
      if (style == 0) {
        // High-contrast stripes, checkerboard, and gradients so voices always move across detail.
        const int checker = ((x / std::max(1, freq / 2)) ^ (y / std::max(1, freq / 2))) & 1;
        r = static_cast<uint8_t>((x * 255 / std::max(1, w - 1) + phase + (checker ? 120 : 0)) & 255);
        g = static_cast<uint8_t>((y * 255 / std::max(1, h - 1) + (x * freq) + (checker ? 0 : 180)) & 255);
        b = static_cast<uint8_t>(((x ^ y) * freq + phase) & 255);
      } else if (style == 1) {
        const double u = static_cast<double>(x) / w, v = static_cast<double>(y) / h;
        r = static_cast<uint8_t>(std::clamp(127.5 + 127.5 * std::sin(6.28318 * (u * freq + phase / 255.0)), 0.0, 255.0));
        g = static_cast<uint8_t>(std::clamp(127.5 + 127.5 * std::cos(6.28318 * (v * freq + u * 2.0)), 0.0, 255.0));
        b = static_cast<uint8_t>(std::clamp(255.0 * ((x + y + phase) % 19) / 18.0, 0.0, 255.0));
      } else if (style == 2) {
        r = static_cast<uint8_t>(rng.pick(0, 255));
        g = static_cast<uint8_t>(rng.pick(0, 255));
        b = static_cast<uint8_t>(rng.pick(0, 255));
      } else if (style == 3) {
        const int ox = (phase * 3) % std::max(1, w), oy = (phase * 5) % std::max(1, h);
        const bool box = std::abs(x - ox) < std::max(1, w / 4) && std::abs(y - oy) < std::max(1, h / 4);
        r = static_cast<uint8_t>(box ? 255 : (x * 7 + phase) & 255);
        g = static_cast<uint8_t>(box ? 40 : (y * 11) & 255);
        b = static_cast<uint8_t>(box ? 220 : ((x + y) * 5) & 255);
      } else {
        r = static_cast<uint8_t>(phase);
        g = static_cast<uint8_t>((phase + 85) & 255);
        b = static_cast<uint8_t>((phase + 170) & 255);
      }
      const size_t k = (static_cast<size_t>(y) * static_cast<size_t>(w) + static_cast<size_t>(x)) * 4;
      buf[k] = r; buf[k + 1] = g; buf[k + 2] = b; buf[k + 3] = 255;
    }
  }
}

double pickParamValue(const ChromaParamInfo &info, Rng &rng) {
  const double span = std::max(1.0, info.max - info.min);
  const double u = rng.unit();
  if (u < 0.20) return info.min;
  if (u < 0.40) return info.max;
  if (u < 0.50) return info.usual;
  if (u < 0.80) {
    const double v = rng.real(info.min, info.max);
    return info.stepped ? std::floor(v + 0.5) : v;
  }
  if (u < 0.95) {
    const int k = rng.pick(0, 5);
    if (k == 0) return info.min - span * rng.real(0.1, 10.0);
    if (k == 1) return info.max + span * rng.real(0.1, 10.0);
    if (k == 2) return -1e9;
    if (k == 3) return 1e9;
    if (k == 4) return -std::numeric_limits<double>::infinity();
    return std::numeric_limits<double>::infinity();
  }
  return std::numeric_limits<double>::quiet_NaN();
}

void setParam(State &st, int id, int idx, double val) {
  chroma_set(st.engine, id, idx, val);
  st.hit(C_set);
  if (id >= 0 && id < static_cast<int>(st.paramSets.size()) && idx >= 0 && idx < st.params[static_cast<size_t>(id)].count) {
    st.paramSets[static_cast<size_t>(id)]++;
  }
}

void setRandomParam(State &st, Rng &rng) {
  const int id = rng.pick(0, static_cast<int>(st.params.size()) - 1);
  const ChromaParamInfo &info = st.params[static_cast<size_t>(id)];
  const int idx = rng.pick(0, info.count - 1);
  setParam(st, info.id, idx, pickParamValue(info, rng));
  if (rng.chance(0.25)) {
    const int gid = rng.chance(0.1) ? rng.pick(-1, static_cast<int>(st.params.size())) : info.id;
    const int gidx = rng.chance(0.1) ? rng.pick(-1, info.count) : idx;
    (void)chroma_get(st.engine, gid, gidx);
    st.hit(C_get);
  }
}

void sendPicture(State &st, Rng &rng, bool asFrame, bool allowHuge) {
  const int maxIdx = static_cast<int>(sizeof(PIC_SIZES) / sizeof(PIC_SIZES[0])) - 1;
  int pick = (allowHuge && rng.chance(0.08)) ? maxIdx : rng.pick(0, maxIdx - 1);
  if (asFrame && !(allowHuge && pick == maxIdx)) pick = rng.pick(0, 8);
  const int w = PIC_SIZES[pick][0], h = PIC_SIZES[pick][1];
  const int style = rng.chance(0.08) ? 4 : rng.pick(0, 3);
  fillPicture(st.pixels, w, h, style, rng);
  st.picW = w; st.picH = h;
  if (asFrame) {
    st.filmSeconds += rng.chance(0.1) ? rng.real(-0.5, 0.0) : rng.real(0.0, 0.12);
    if (st.filmSeconds < 0) st.filmSeconds = 0;
    chroma_set_frame(st.engine, st.pixels.data(), w, h, st.filmSeconds);
    st.hit(C_set_frame);
  } else {
    chroma_set_picture(st.engine, st.pixels.data(), w, h);
    st.hit(C_set_picture);
  }
}

void sendFormula(State &st, Rng &rng, bool checkOnly = false) {
  const bool good = rng.chance(0.65);
  const char *text = good
    ? st.goodFormulas[static_cast<size_t>(rng.pick(0, static_cast<int>(st.goodFormulas.size()) - 1))].c_str()
    : BROKEN_FORMULAS[rng.pick(0, static_cast<int>(sizeof(BROKEN_FORMULAS) / sizeof(BROKEN_FORMULAS[0])) - 1)];
  if (checkOnly) {
    (void)chroma_is_formula(text);
    st.hit(C_is_formula);
    // The app draws a path of anyone's with this. The list is as long as asked for and no longer, for the checker to see an end overrun.
    std::vector<double> times(static_cast<size_t>(rng.pick(0, 40)));
    for (double &t : times) t = rng.chance(0.05) ? 1e300 : rng.real(-10, 1000);
    const int points = rng.pick(1, CHROMA_POINTS);
    std::vector<double> places(times.size() * static_cast<size_t>(points));
    (void)chroma_trace(text, times.data(), static_cast<int>(times.size()), points, rng.real(1, 4000), rng.real(1, 4000), places.data());
    st.hit(C_trace);
    return;
  }
  char why[128]{};
  const int axis = rng.chance(0.05) ? rng.pick(-1, 2) : rng.pick(0, 1);
  (void)chroma_set_formula(st.engine, axis, text, rng.chance(0.1) ? nullptr : why, sizeof why);
  st.hit(C_set_formula);
}

void queryMeta(State &st, Rng &rng) {
  const int n = chroma_param_count();
  st.hit(C_param_count);
  const int nth = rng.pick(-1, n);
  const ChromaParamInfo info = chroma_param_info(nth);
  st.hit(C_param_info);
  (void)chroma_param_choice(info.id, rng.pick(-1, 16));
  st.hit(C_param_choice);
  int notes[12]{};
  (void)chroma_scale_notes(rng.pick(-1, 16), notes);
  st.hit(C_scale_notes);
  double usual = 0;
  const int sliderParams[] = {CHROMA_CHARACTER_PARAMS, CHROMA_DRONE_CHARACTER_PARAMS, CHROMA_SEQ_CHARACTER_PARAMS};
  const int base = sliderParams[rng.pick(0, 2)] + rng.pick(0, 3);
  (void)chroma_effect_slider(base, rng.pick(0, 7), rng.pick(0, 6), &usual);
  st.hit(C_effect_slider);
}

void drainMidi(State &st) {
  int total = 0;
  for (int guard = 0; guard < 20; guard++) {
    const int n = chroma_take_midi(st.engine, st.midiBuf.data(), static_cast<int>(st.midiBuf.size()));
    st.hit(C_take_midi);
    total += n;
    if (n < static_cast<int>(st.midiBuf.size())) break;
  }
  (void)total;
}

// Another program's frame made small and brought up. Both pictures have exactly their size, so a row too many is
// found; the halves are any bits at all, infinities and NaN among them. Some sizes and rows can't be.
void shrinkFrame(State &st, Rng &rng) {
  const bool half = rng.chance(0.5);
  const size_t each = half ? 8 : 4;
  const int w = rng.pick(1, 90), h = rng.pick(1, 60), toW = rng.pick(1, 64), toH = rng.pick(1, 48);
  const size_t row = static_cast<size_t>(w) * each + static_cast<size_t>(rng.pick(0, 3)) * each;
  std::vector<uint8_t> from(row * static_cast<size_t>(h - 1) + static_cast<size_t>(w) * each), to(static_cast<size_t>(toW) * static_cast<size_t>(toH) * 4);
  for (auto &b : from) b = static_cast<uint8_t>(rng.pick(0, 255));
  const ChromaPixels kind = half ? CHROMA_RGBA_HALF : CHROMA_BGRA8;
  double before = 0;
  for (int k = 0; k < 2; k++) {
    if (!chroma_shrink(from.data(), w, h, row, kind, rng.chance(0.5), to.data(), toW, toH)) {
      std::fprintf(stderr, "FAULT: chroma_shrink refused %d x %d to %d x %d\n", w, h, toW, toH);
      std::exit(1);
    }
    st.hit(C_shrink);
    before = chroma_expose(to.data(), toW, toH, rng.chance(0.2) ? rng.real(-1, 1e9) : rng.real(0, 0.1), before);
    st.hit(C_expose);
    if (!(before >= 1 && before <= 4)) { std::fprintf(stderr, "FAULT: chroma_expose gave %g\n", before); std::exit(1); }
  }
  if (chroma_shrink(from.data(), rng.pick(-2, 0), h, row, kind, false, to.data(), toW, toH) || chroma_shrink(from.data(), w, h, row, kind, false, to.data(), toW, -toH)
    || chroma_shrink(from.data(), w, h, static_cast<size_t>(w) * each - 1, kind, false, to.data(), toW, toH)) {
    std::fprintf(stderr, "FAULT: chroma_shrink took a size that can't be\n");
    std::exit(1);
  }
}

void inspect(State &st, Rng &rng) {
  if (rng.chance(0.1)) shrinkFrame(st, rng);
  ChromaPoint pts[CHROMA_POINTS]{};
  (void)chroma_read(st.engine, pts);
  st.hit(C_read);
  (void)chroma_playhead(st.engine);
  st.hit(C_playhead);
  (void)chroma_step(st.engine);
  st.hit(C_step);
  float peak = 0, red = 0;
  chroma_meter(st.engine, &peak, &red);
  st.hit(C_meter);
  if (rng.chance(0.5)) {
    const int count = rng.pick(1, 64);
    if (st.loopBuf.size() < static_cast<size_t>(2 * count)) st.loopBuf.resize(static_cast<size_t>(2 * count));
    (void)chroma_loop(st.engine, rng.pick(-1, CHROMA_POINTS), st.loopBuf.data(), count);
    st.hit(C_loop);
  }
  if (rng.chance(0.25)) {
    ChromaColour cols[CHROMA_COLOURS]{};
    (void)chroma_read_colours(st.engine, cols);
    st.hit(C_read_colours);
  }
}

void feedInput(State &st, Rng &rng, bool swap) {
  if (swap || !st.input) {
    if (st.input) {
      chroma_set_input(st.engine, nullptr);
      st.hit(C_set_input);
      chroma_input_release(st.input);
      st.hit(C_input_release);
      st.input = nullptr;
    }
    if (rng.chance(0.85) || swap) {
      st.inputRate = RATES[rng.pick(0, 3)];
      st.input = chroma_input_create(st.engine, st.inputRate);
      st.hit(C_input_create);
      chroma_set_input(st.engine, st.input);
      st.hit(C_set_input);
    }
  }
  if (!st.input) return;
  const bool streaming = rng.chance(0.6);
  const int n = streaming ? rng.pick(256, 1024) : rng.pick(0, 2048);
  for (int k = 0; k < n; k++) {
    const float v = static_cast<float>(0.4 * std::sin(0.05 * k));
    st.inL[static_cast<size_t>(k)] = v;
    st.inR[static_cast<size_t>(k)] = -v;
  }
  const double ahead = streaming ? rng.real(0.04, 0.16) : (rng.chance(0.15) ? rng.real(-0.2, 0.0) : rng.real(0.0, 0.5));
  chroma_input_write(st.input, st.inL.data(), st.inR.data(), n, ahead, streaming ? rng.chance(0.05) : rng.chance(0.25));
  st.hit(C_input_write);
  chroma_set_input_level(st.engine, rng.chance(0.1) ? std::numeric_limits<double>::quiet_NaN() : (streaming ? rng.real(0.2, 1.0) : rng.real(-0.5, 5.0)), rng.chance(0.5));
  st.hit(C_set_input_level);
  (void)chroma_bus_delay(st.engine);
  st.hit(C_bus_delay);
}

void sendHostMidi(State &st, Rng &rng) {
  const int kind = rng.pick(0, 6);
  uint8_t s = 0x90, a = static_cast<uint8_t>(rng.pick(0, 127)), b = static_cast<uint8_t>(rng.pick(1, 127));
  if (kind <= 2) {
    // Press single note or cluster chord.
    const int count = kind == 2 ? rng.pick(3, 5) : 1;
    const uint8_t ch = static_cast<uint8_t>(rng.pick(0, 15));
    for (int i = 0; i < count; i++) {
      chroma_midi(st.engine, static_cast<uint8_t>(0x90 | ch), static_cast<uint8_t>(std::clamp(a + i * 3, 0, 127)), b);
      st.hit(C_midi);
    }
    return;
  }
  if (kind == 3) { s = 0x80; b = 0; }
  else if (kind == 4) { s = 0x90; b = 0; }
  else if (kind == 5) { s = 0xB0; a = 64; b = static_cast<uint8_t>(rng.chance(0.5) ? 127 : 0); }
  else { s = 0xB0; a = static_cast<uint8_t>(rng.chance(0.5) ? 120 : (rng.chance(0.5) ? 123 : rng.pick(128, 255))); b = 0; }
  chroma_midi(st.engine, s, a, b);
  st.hit(C_midi);
}

void sendHostSong(State &st, Rng &rng) {
  const double roll = rng.unit();
  if (roll < 0.08) { st.hostTempo = 0; st.hostBeat = std::numeric_limits<double>::quiet_NaN(); }
  else if (roll < 0.14) { st.hostTempo = -rng.real(1, 120); st.hostBeat = -rng.real(0, 4); }
  else if (roll < 0.55) { st.hostTempo = rng.real(20, 300); st.hostBeat = rng.real(-1.0, 32.0); st.hostMoving = true; }
  else if (roll < 0.70) { st.hostTempo = rng.real(1, 600); st.hostBeat = rng.real(0.0, 8.0); st.hostMoving = !st.hostMoving; }
  if (rng.chance(0.2)) st.hostMoving = !st.hostMoving;
  chroma_song(st.engine, st.hostTempo, st.hostBeat, st.hostMoving);
  st.hit(C_song);
}

void feedClock(State &st, Rng &rng) {
  if (st.clockBurst > 0) {
    // Realistic 24 PPQN pulse train so ClockIn locks onto a tempo and drives the engine.
    st.clockBurst--;
    st.clockSeconds += st.clockStep;
    chroma_hear_clock(st.engine, 0xF8, 0, 0, st.clockSeconds + rng.real(-0.001, 0.001));
    st.hit(C_hear_clock);
    (void)chroma_clock_tempo(st.engine);
    st.hit(C_clock_tempo);
    return;
  }
  const int kind = rng.pick(0, 8);
  st.clockSeconds += rng.real(0.005, 0.04);
  if (kind <= 2) {
    st.clockStep = 60.0 / (rng.real(40.0, 260.0) * 24.0);
    st.clockBurst = rng.pick(6, 20);
    chroma_hear_clock(st.engine, 0xFA, 0, 0, st.clockSeconds);
  } else if (kind == 3) {
    chroma_hear_clock(st.engine, 0xF8, 0, 0, st.clockSeconds + rng.real(-0.006, 0.006));
  } else if (kind == 4) {
    chroma_hear_clock(st.engine, 0xFB, 0, 0, st.clockSeconds);
  } else if (kind == 5) {
    chroma_hear_clock(st.engine, 0xFC, 0, 0, st.clockSeconds);
  } else if (kind == 6) {
    chroma_hear_clock(st.engine, 0xF2, static_cast<uint8_t>(rng.pick(0, 127)), static_cast<uint8_t>(rng.pick(0, 127)), st.clockSeconds);
  } else {
    chroma_hear_clock(st.engine, rng.chance(0.5) ? 0x00 : 0x90, 0, 0, st.clockSeconds);
  }
  st.hit(C_hear_clock);
  (void)chroma_clock_tempo(st.engine);
  st.hit(C_clock_tempo);
}

void renderBlock(State &st, Rng &rng, int frames) {
  const bool withTime = rng.chance(0.5);
  if (withTime) {
    const double at = rng.chance(0.08) ? st.engineSeconds + rng.real(-0.2, 2.0) : st.engineSeconds;
    chroma_render_at(st.engine, st.left.data(), st.right.data(), frames, at);
    st.hit(C_render_at);
  } else {
    chroma_render(st.engine, st.left.data(), st.right.data(), frames);
    st.hit(C_render);
  }
  for (int k = 0; k < frames; k++) {
    const float l = st.left[static_cast<size_t>(k)], r = st.right[static_cast<size_t>(k)];
    if (!std::isfinite(l) || !std::isfinite(r)) {
      std::fprintf(stderr,
        "FAULT: non-finite sample at stress.cpp:%d (seed=%llu rate=%.0f frame=%lld offset=%d block=%d left=%g right=%g)\n",
        __LINE__, static_cast<unsigned long long>(st.seed), st.rate, static_cast<long long>(st.totalFrames + k), k, frames,
        static_cast<double>(l), static_cast<double>(r));
      std::exit(3);
    }
  }
  st.totalFrames += frames;
  st.totalSeconds += frames / st.rate;
  st.engineSeconds += frames / st.rate;
  if (st.hostMoving && st.hostTempo > 0) st.hostBeat += (frames / st.rate) * (st.hostTempo / 60.0);
}

void destroyEngine(State &st) {
  if (st.input) {
    if (st.engine) { chroma_set_input(st.engine, nullptr); st.hit(C_set_input); }
    chroma_input_release(st.input);
    st.hit(C_input_release);
    st.input = nullptr;
  }
  if (st.engine) {
    chroma_destroy(st.engine);
    st.hit(C_destroy);
    st.engine = nullptr;
  }
}

void makeEngine(State &st, Rng &rng, double rate) {
  destroyEngine(st);
  st.rate = rate;
  st.engine = chroma_create(rate);
  st.hit(C_create);
  st.engines++;
  st.engineSeconds = 0;
  st.hostActive = false;
  st.playing = true;
  fillPicture(st.pixels, 64, 48, 0, rng);
  st.picW = 64; st.picH = 48;
  chroma_set_picture(st.engine, st.pixels.data(), 64, 48);
  st.hit(C_set_picture);
  chroma_set_playing(st.engine, true);
  st.hit(C_set_playing);
}

// Guarantees every parameter and every C API entry point runs at least once per seed.
void warmupCoverage(State &st, Rng &rng) {
  queryMeta(st, rng);
  sendFormula(st, rng, true);
  sendFormula(st, rng, false);
  chroma_begin(st.engine);
  st.hit(C_begin);
  for (size_t id = 0; id < st.params.size(); id++) {
    const ChromaParamInfo &info = st.params[id];
    const int idx = rng.pick(0, info.count - 1);
    setParam(st, info.id, idx, pickParamValue(info, rng));
  }
  setParam(st, CHROMA_SYNTH_ENABLED, 0, 1);
  setParam(st, CHROMA_MASTER_VOLUME, 0, 0.5);
  setParam(st, CHROMA_SOUND_MODE, 0, 1);
  chroma_end(st.engine, true);
  st.hit(C_end);
  chroma_send_midi(st.engine, CHROMA_MIDI_EACH, 0);
  st.hit(C_send_midi);
  feedInput(st, rng, true);
  chroma_follow_clock(st.engine, true);
  st.hit(C_follow_clock);
  chroma_send_clock(st.engine, true);
  st.hit(C_send_clock);
  feedClock(st, rng);
  chroma_follow_clock(st.engine, false);
  st.hit(C_follow_clock);
  chroma_send_clock(st.engine, false);
  st.hit(C_send_clock);
  chroma_host(st.engine, CHROMA_WITH_SONG, true, true);
  st.hit(C_host);
  sendHostMidi(st, rng);
  sendHostSong(st, rng);
  chroma_play_step(st.engine, 0, 0);
  st.hit(C_play_step);
  sendPicture(st, rng, true, false);
  sendPicture(st, rng, false, true);
  renderBlock(st, rng, 128);
  inspect(st, rng);
  ChromaColour cols[CHROMA_COLOURS]{};
  (void)chroma_read_colours(st.engine, cols);
  st.hit(C_read_colours);
  if (st.loopBuf.size() < 16) st.loopBuf.resize(16);
  (void)chroma_loop(st.engine, 0, st.loopBuf.data(), 8);
  st.hit(C_loop);
  drainMidi(st);
}

void runHostChaos(State &st, Rng &rng, double budgetSec) {
  // Turn off external clock so host.song / host.midi lead directly.
  chroma_follow_clock(st.engine, false); st.hit(C_follow_clock);
  chroma_send_clock(st.engine, false); st.hit(C_send_clock);
  const ChromaPlays modes[] = {CHROMA_ALWAYS, CHROMA_WITH_KEYS, CHROMA_WITH_SONG};
  chroma_host(st.engine, modes[rng.pick(0, 2)], rng.chance(0.75), rng.chance(0.9));
  st.hit(C_host);
  st.hostActive = true;
  if (!st.playing) { chroma_set_playing(st.engine, true); st.hit(C_set_playing); st.playing = true; }
  // Detailed picture so voices constantly change across the scan path.
  const int sz = rng.pick(4, 7);
  fillPicture(st.pixels, PIC_SIZES[sz][0], PIC_SIZES[sz][1], rng.pick(0, 2), rng);
  chroma_set_picture(st.engine, st.pixels.data(), PIC_SIZES[sz][0], PIC_SIZES[sz][1]);
  st.hit(C_set_picture);
  setParam(st, CHROMA_SYNTH_ENABLED, 0, 1);
  setParam(st, CHROMA_DRONE_ENABLED, 0, rng.chance(0.6) ? 1 : 0);
  setParam(st, CHROMA_SEQ_ENABLED, 0, rng.chance(0.8) ? 1 : 0);
  setParam(st, CHROMA_SEQ_SYNCED, 0, rng.chance(0.7) ? 1 : 0);
  setParam(st, CHROMA_SEQUENCER_ENABLED, 0, rng.chance(0.7) ? 1 : 0);
  setParam(st, CHROMA_SCAN_SPEED_SYNCED, 0, rng.chance(0.6) ? 1 : 0);
  setParam(st, CHROMA_SCORE_SYNCED, 0, rng.chance(0.5) ? 1 : 0);
  setParam(st, CHROMA_SOUND_MODE, 0, rng.pick(0, 3));
  setParam(st, CHROMA_VOICE_COUNT, 0, rng.pick(4, 32));
  setParam(st, CHROMA_SEQ_VOLUME, 0, rng.real(0.3, 1.0));
  setParam(st, CHROMA_SEQ_GENERATIVE, 0, rng.chance(0.5) ? 1 : 0);
  setParam(st, CHROMA_SEQ_MUTATION_RATE, 0, rng.real(0.1, 1.0));
  setParam(st, CHROMA_SEQ_SWING, 0, rng.real(0.0, 1.0));
  setParam(st, CHROMA_RACK_MODEL, 0, rng.pick(0, 4));
  setParam(st, CHROMA_RACK_BED, 0, rng.pick(0, 4));
  setParam(st, CHROMA_RACK_STRUM, 0, rng.real(0.0, 1.0));
  setParam(st, CHROMA_SCAN_POINT_SIZE, 0, rng.pick(1, 30));
  for (int v = 0; v < 4; v++) {
    setParam(st, CHROMA_SEQ_VOICE_VOLUME, v, rng.real(0.3, 1.0));
    setParam(st, CHROMA_SEQ_WAVE, v, rng.pick(0, 12));
    setParam(st, CHROMA_DRONE_WAVE, v, rng.pick(0, 12));
    for (int s = 0; s < CHROMA_STEPS; s += 2) {
      setParam(st, CHROMA_SEQ_STEP_ON, v * CHROMA_STEPS + s, 1);
      setParam(st, CHROMA_SEQ_STEP_CHANCE, v * CHROMA_STEPS + s, 1);
      setParam(st, CHROMA_SEQ_STEP_VOLUME, v * CHROMA_STEPS + s, rng.real(0.3, 1.0));
    }
  }
  chroma_send_midi(st.engine, rng.chance(0.5) ? CHROMA_MIDI_EACH : CHROMA_MIDI_ONE, rng.pick(0, 15));
  st.hit(C_send_midi);
  st.hostTempo = rng.real(60, 220);
  st.hostBeat = rng.real(0, 4);
  st.hostMoving = true;
  chroma_song(st.engine, st.hostTempo, st.hostBeat, true); st.hit(C_song);

  const double endAt = st.totalSeconds + budgetSec;
  while (st.totalSeconds < endAt) {
    if (rng.chance(0.35)) sendHostMidi(st, rng);
    if (rng.chance(0.55)) sendHostSong(st, rng);
    if (rng.chance(0.25)) {
      const int toggle[] = {
        CHROMA_SEQ_SYNCED, CHROMA_SEQ_ENABLED, CHROMA_SEQUENCER_ENABLED, CHROMA_SCAN_SPEED_SYNCED,
        CHROMA_SCORE_SYNCED, CHROMA_SOUND_MODE, CHROMA_DRONE_ENABLED, CHROMA_SYNTH_ENABLED,
        CHROMA_PLAY_ON_MOTION, CHROMA_PLAY_ON_CHANGE, CHROMA_EVOLVING, CHROMA_RACK_MODEL,
      };
      const int id = toggle[rng.pick(0, static_cast<int>(sizeof(toggle) / sizeof(toggle[0])) - 1)];
      setParam(st, id, 0, id == CHROMA_SOUND_MODE ? rng.pick(0, 3) : (id == CHROMA_RACK_MODEL ? rng.pick(0, 4) : rng.pick(0, 1)));
    }
    if (rng.chance(0.15)) sendPicture(st, rng, true, true);
    if (rng.chance(0.18)) {
      chroma_play_step(st.engine, rng.pick(-1, 4), rng.pick(-1, CHROMA_STEPS));
      st.hit(C_play_step);
    }
    if (rng.chance(0.15)) {
      chroma_host(st.engine, modes[rng.pick(0, 2)], rng.chance(0.7), rng.chance(0.9));
      st.hit(C_host);
    }
    if (rng.chance(0.08)) {
      st.playing = !st.playing;
      chroma_set_playing(st.engine, st.playing);
      st.hit(C_set_playing);
    }
    // Small blocks (1..128) close together reproduce host automation and jump races.
    const int block = rng.chance(0.15) ? rng.pick(1, 16) : rng.pick(16, 128);
    renderBlock(st, rng, block);
    if (rng.chance(0.2)) drainMidi(st);
    if (rng.chance(0.15)) inspect(st, rng);
  }
}

void runSweep(State &st, Rng &rng, double budgetSec) {
  const double endAt = st.totalSeconds + budgetSec;
  while (st.totalSeconds < endAt) {
    if (rng.chance(0.25)) {
      chroma_begin(st.engine); st.hit(C_begin);
      const int changes = rng.pick(1, 18);
      for (int i = 0; i < changes; i++) setRandomParam(st, rng);
      if (rng.chance(0.5)) sendFormula(st, rng);
      chroma_end(st.engine, rng.chance(0.5)); st.hit(C_end);
    } else {
      const int changes = rng.pick(1, 6);
      for (int i = 0; i < changes; i++) setRandomParam(st, rng);
    }
    if (rng.chance(0.2)) sendPicture(st, rng, rng.chance(0.45), rng.chance(0.2));
    if (rng.chance(0.2)) sendFormula(st, rng, rng.chance(0.2));
    if (rng.chance(0.15)) {
      const ChromaMidiMode mm[] = {CHROMA_MIDI_OFF, CHROMA_MIDI_ONE, CHROMA_MIDI_EACH};
      chroma_send_midi(st.engine, mm[rng.pick(0, 2)], rng.pick(-1, 16));
      st.hit(C_send_midi);
    }
    if (rng.chance(0.15)) {
      st.playing = rng.chance(0.8);
      chroma_set_playing(st.engine, st.playing); st.hit(C_set_playing);
    }
    if (rng.chance(0.1)) queryMeta(st, rng);
    const int block = rng.chance(0.5) ? rng.pick(1, 256) : rng.pick(257, 4096);
    renderBlock(st, rng, block);
    if (rng.chance(0.5)) drainMidi(st);
    if (rng.chance(0.4)) inspect(st, rng);
  }
}

void runClockAndInput(State &st, Rng &rng, double budgetSec) {
  chroma_follow_clock(st.engine, rng.chance(0.8)); st.hit(C_follow_clock);
  chroma_send_clock(st.engine, rng.chance(0.8)); st.hit(C_send_clock);
  chroma_send_midi(st.engine, rng.chance(0.5) ? CHROMA_MIDI_ONE : CHROMA_MIDI_EACH, rng.pick(0, 15));
  st.hit(C_send_midi);
  feedInput(st, rng, true);
  const double endAt = st.totalSeconds + budgetSec;
  while (st.totalSeconds < endAt) {
    feedClock(st, rng);
    feedInput(st, rng, rng.chance(0.12));
    if (rng.chance(0.2)) {
      chroma_follow_clock(st.engine, rng.chance(0.6)); st.hit(C_follow_clock);
      chroma_send_clock(st.engine, rng.chance(0.6)); st.hit(C_send_clock);
    }
    if (rng.chance(0.15)) {
      st.playing = !st.playing;
      chroma_set_playing(st.engine, st.playing); st.hit(C_set_playing);
    }
    if (rng.chance(0.25)) sendPicture(st, rng, true, false);
    const int block = rng.chance(0.5) ? rng.pick(16, 256) : rng.pick(257, 2048);
    renderBlock(st, rng, block);
    if (rng.chance(0.7)) drainMidi(st);
    if (rng.chance(0.3)) inspect(st, rng);
  }
}

void runWild(State &st, Rng &rng, double budgetSec) {
  const double endAt = st.totalSeconds + budgetSec;
  while (st.totalSeconds < endAt) {
    if (rng.chance(0.18)) makeEngine(st, rng, RATES[rng.pick(0, 3)]);
    for (int i = 0; i < rng.pick(0, 4); i++) setRandomParam(st, rng);
    if (rng.chance(0.3)) { st.playing = !st.playing; chroma_set_playing(st.engine, st.playing); st.hit(C_set_playing); }
    if (rng.chance(0.2)) sendHostMidi(st, rng);
    if (rng.chance(0.2)) sendHostSong(st, rng);
    const int block = rng.chance(0.3) ? rng.pick(1, 64) : (rng.chance(0.5) ? rng.pick(65, 512) : rng.pick(513, 4096));
    renderBlock(st, rng, block);
    if (rng.chance(0.3)) inspect(st, rng);
  }
}

} // namespace

int main(int argc, char **argv) {
  if (argc < 3 || argc > 4) {
    std::fprintf(stderr, "usage: stress <seed> <seconds> [formulas.txt]\n");
    return 2;
  }
  State st;
  st.seed = std::strtoull(argv[1], nullptr, 10);
  const double targetSeconds = std::strtod(argv[2], nullptr);
  if (!(targetSeconds > 0)) {
    std::fprintf(stderr, "seconds must be > 0\n");
    return 2;
  }
  st.goodFormulas = loadFormulas(argc == 4 ? argv[3] : nullptr);
  st.left.resize(4096);
  st.right.resize(4096);
  st.inL.resize(2048);
  st.inR.resize(2048);
  st.midiBuf.resize(64);
  st.loopBuf.resize(128);

  Rng rng(st.seed);
  const int pCount = chroma_param_count();
  st.hit(C_param_count);
  st.params.reserve(static_cast<size_t>(pCount));
  for (int i = 0; i < pCount; i++) {
    st.params.push_back(chroma_param_info(i));
    st.hit(C_param_info);
  }
  st.paramSets.assign(static_cast<size_t>(pCount), 0);

  makeEngine(st, rng, RATES[rng.pick(0, 3)]);
  warmupCoverage(st, rng);

  // Give each regime a healthy slice; recreate the engine at least once for multi-rate testing.
  int phase = 0;
  while (st.totalSeconds < targetSeconds) {
    const double slice = std::min(targetSeconds - st.totalSeconds, rng.real(0.12, 0.30));
    if (phase == 0) runHostChaos(st, rng, slice);
    else if (phase == 1) runSweep(st, rng, slice);
    else if (phase == 2) runClockAndInput(st, rng, slice);
    else runWild(st, rng, slice);
    phase = (phase + 1) % 4;
    if (phase == 0 && st.totalSeconds < targetSeconds) makeEngine(st, rng, RATES[rng.pick(0, 3)]);
  }
  if (st.engines < 2) {
    makeEngine(st, rng, RATES[(rng.pick(1, 3))]);
    renderBlock(st, rng, 64);
  }
  destroyEngine(st);

  for (int c = 0; c < C_COUNT; c++) {
    std::printf("CALL %s %llu\n", CALL_NAMES[c], static_cast<unsigned long long>(st.calls[static_cast<size_t>(c)]));
  }
  for (size_t id = 0; id < st.params.size(); id++) {
    std::printf("PARAM %d %s %llu\n", st.params[id].id, st.params[id].key, static_cast<unsigned long long>(st.paramSets[id]));
  }
  std::printf("DONE seed=%llu seconds=%.3f frames=%lld engines=%d\n",
    static_cast<unsigned long long>(st.seed), st.totalSeconds, static_cast<long long>(st.totalFrames), st.engines);
  return 0;
}
