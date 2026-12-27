// Exercises chroma_core.h from the threads its header allows, for Clang's thread checker.
//   chroma-threads <seed> <seconds>
// Each thread keeps running until the time is up and prints how many calls of each kind it made.
// No locks, no suppressions, and no no_sanitize around engine calls.
#include "chroma_core.h"
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <string>
#include <thread>
#include <vector>

namespace {

struct Rng {
  uint64_t state;
  explicit Rng(uint64_t seed) : state(seed ? seed : 0x9e3779b97f4a7c15ULL) {}
  uint64_t next() {
    uint64_t x = state;
    x ^= x >> 12;
    x ^= x << 25;
    x ^= x >> 27;
    state = x;
    return x * 0x2545f4914f6cdd1dULL;
  }
  bool chance(int num, int den) { return static_cast<int>(next() % static_cast<uint64_t>(den)) < num; }
  int range(int lo, int hi) { return lo + static_cast<int>(next() % static_cast<uint64_t>(hi - lo + 1)); }
  double uniform(double lo, double hi) {
    return lo + (static_cast<double>(next() >> 11) * (1.0 / 9007199254740992.0)) * (hi - lo);
  }
};

struct ParamSpec {
  int id;
  int count;
  double min;
  double max;
  bool stepped;
  bool favorOn;
};

bool isFavoredSwitch(int id) {
  return id == CHROMA_SYNTH_ENABLED || id == CHROMA_DRONE_ENABLED || id == CHROMA_SEQ_ENABLED ||
         id == CHROMA_SEQ_GENERATIVE || id == CHROMA_PLAY_ON_MOTION || id == CHROMA_SEQUENCER_ENABLED ||
         id == CHROMA_EVOLVING;
}

void setRandomParam(ChromaEngine *e, const std::vector<ParamSpec> &params, Rng &rng) {
  const ParamSpec &p = params[static_cast<size_t>(rng.range(0, static_cast<int>(params.size()) - 1))];
  const int index = p.count > 1 ? rng.range(0, p.count - 1) : 0;
  double v = 0;
  if (p.favorOn) {
    v = rng.chance(7, 10) ? 1.0 : 0.0;
  } else if (p.stepped) {
    v = static_cast<double>(rng.range(static_cast<int>(p.min), static_cast<int>(p.max)));
  } else {
    v = rng.uniform(p.min, p.max);
  }
  chroma_set(e, p.id, index, v);
}

std::vector<uint8_t> makePicture(int w, int h, uint64_t seed) {
  Rng rng(seed);
  std::vector<uint8_t> rgba(static_cast<size_t>(w) * static_cast<size_t>(h) * 4);
  for (int y = 0; y < h; y++) {
    for (int x = 0; x < w; x++) {
      const size_t k = (static_cast<size_t>(y) * static_cast<size_t>(w) + static_cast<size_t>(x)) * 4;
      rgba[k + 0] = static_cast<uint8_t>((x * 255 / (w > 1 ? w - 1 : 1) + rng.range(0, 40)) & 255);
      rgba[k + 1] = static_cast<uint8_t>((y * 255 / (h > 1 ? h - 1 : 1) + rng.range(0, 40)) & 255);
      rgba[k + 2] = static_cast<uint8_t>(rng.range(0, 255));
      rgba[k + 3] = 255;
    }
  }
  return rgba;
}

uint64_t parseSeed(const char *s) {
  char *end = nullptr;
  const unsigned long long v = std::strtoull(s, &end, 10);
  if (!s[0] || !end || *end != '\0') {
    std::fprintf(stderr, "invalid seed: %s\n", s);
    std::exit(2);
  }
  return static_cast<uint64_t>(v);
}

double parseSeconds(const char *s) {
  char *end = nullptr;
  const double v = std::strtod(s, &end);
  if (!s[0] || !end || *end != '\0' || !std::isfinite(v) || v <= 0.0) {
    std::fprintf(stderr, "invalid seconds: %s\n", s);
    std::exit(2);
  }
  return v;
}

// For the threads that only ask or hand over: without it they take the machine's cores from the audio thread, which under
// the checker needs some 14 ms for a block as it is.
void rest() { std::this_thread::sleep_for(std::chrono::microseconds(200)); }

} // namespace

int main(int argc, char **argv) {
  if (argc != 3) {
    std::fprintf(stderr, "usage: %s <seed> <seconds>\n", argc > 0 ? argv[0] : "chroma-threads");
    return 2;
  }
  const uint64_t seed = parseSeed(argv[1]);
  const double seconds = parseSeconds(argv[2]);
  Rng setupRng(seed ^ 0x123456789abcdef0ULL);
  const double sampleRate = setupRng.chance(1, 2) ? 48000.0 : 44100.0;
  const double otherRate = sampleRate == 48000.0 ? 44100.0 : 48000.0;

  const int paramCount = chroma_param_count();
  std::vector<ParamSpec> params;
  params.reserve(static_cast<size_t>(paramCount));
  for (int i = 0; i < paramCount; i++) {
    const ChromaParamInfo info = chroma_param_info(i);
    params.push_back({info.id, info.count, info.min, info.max, info.stepped, isFavoredSwitch(info.id)});
    for (int n = 0; chroma_param_choice(info.id, n); n++) {}
  }
  int scaleNotes[12]{};
  for (int s = 0; s <= 12; s++) (void)chroma_scale_notes(s, scaleNotes);
  double sliderUsual = 0;
  for (int p : {CHROMA_CHARACTER_PARAMS, CHROMA_MOVEMENT_PARAMS, CHROMA_DIFFUSION_PARAMS, CHROMA_TEXTURE_PARAMS}) {
    for (int e = 0; e <= 6; e++) {
      for (int k = 0; chroma_effect_slider(p, e, k, &sliderUsual); k++) {}
    }
  }
  (void)chroma_is_formula("(t * 500) % w");
  const double when = 1;
  double places[4]{};
  (void)chroma_trace("(t * 500) % w", &when, 1, 4, 320, 180, places);

  ChromaEngine *engine = chroma_create(sampleRate);
  ChromaInput *inputSame = chroma_input_create(engine, sampleRate);
  ChromaInput *inputResampled = chroma_input_create(engine, otherRate);
  ChromaInput *inputs[2] = {inputSame, inputResampled};

  // Initial state before threads start so synthesis, motion, and MIDI output begin right away.
  const std::vector<uint8_t> initialPic = makePicture(32, 24, seed ^ 100);
  chroma_set_picture(engine, initialPic.data(), 32, 24);
  chroma_set(engine, CHROMA_SYNTH_ENABLED, 0, 1);
  chroma_set(engine, CHROMA_DRONE_ENABLED, 0, 1);
  chroma_set(engine, CHROMA_SEQ_ENABLED, 0, 1);
  chroma_set(engine, CHROMA_PLAY_ON_MOTION, 0, 1);
  chroma_send_midi(engine, CHROMA_MIDI_EACH, 0);
  chroma_set_input(engine, inputSame);
  chroma_set_playing(engine, true);

  struct PictureBuf { int w, h; std::vector<uint8_t> rgba; };
  const std::vector<PictureBuf> pics = {
      {16, 12, makePicture(16, 12, seed ^ 11)},
      {24, 18, makePicture(24, 18, seed ^ 22)},
      {32, 24, makePicture(32, 24, seed ^ 33)},
      {48, 36, makePicture(48, 36, seed ^ 44)},
  };

  static const char *const FORMULAS[] = {
      "(t * 500) % w",
      "(i / n) * h",
      "w * 0.5 + cos(t * 1.5 + i * 0.4) * w * 0.3",
      "h * 0.5 + sin(t * 2.0 + i * 0.7) * h * 0.3",
      "((t * 120) + i * 37) % w",
      "abs(sin(t + i * 0.2)) * h",
      "1 + (",
  };
  constexpr int FORMULA_COUNT = static_cast<int>(sizeof(FORMULAS) / sizeof(FORMULAS[0]));
  static const int BLOCKS[] = {16, 32, 37, 64, 64, 128, 193, 512}; // mostly small: a hand-over happens once a block, not once a sample
  constexpr int BLOCK_COUNT = static_cast<int>(sizeof(BLOCKS) / sizeof(BLOCKS[0]));

  std::atomic<bool> stop{false};

  struct AudioStats { uint64_t render = 0, render_at = 0, set = 0, midi = 0, song = 0; } audioStats;
  struct ControlStats {
    uint64_t set = 0, get = 0, begin = 0, end = 0, formula = 0, playing = 0, input = 0, input_level = 0;
    uint64_t bus_delay = 0, host = 0, follow_clock = 0, send_clock = 0, clock_tempo = 0, send_midi = 0;
    uint64_t read_colours = 0, loop = 0, step = 0, play_step = 0, playhead = 0;
  } controlStats;
  struct ReaderStats { uint64_t read = 0, meter = 0; } readerStats;
  struct PictureStats { uint64_t set_picture = 0, set_frame = 0; } pictureStats;
  struct InputStats { uint64_t write = 0; } inputStats;
  struct MidiStats { uint64_t take_midi = 0, taken = 0; } midiStats;
  struct ClockStats { uint64_t hear_clock = 0; } clockStats;

  // Audio thread: chroma_render, chroma_render_at, chroma_set (host automation), chroma_midi, chroma_song.
  std::thread audioThread([&] {
    Rng rng(seed ^ 0xa0d10ULL);
    std::vector<float> left(512), right(512);
    double now = 0.0, beat = 0.0, tempo = 120.0;
    bool moving = true;
    while (!stop.load(std::memory_order_relaxed)) {
      if (rng.chance(1, 3)) {
        setRandomParam(engine, params, rng);
        audioStats.set++;
      }
      if (rng.chance(1, 3)) {
        const int kind = rng.range(0, 4);
        if (kind == 0) chroma_midi(engine, 0x90, static_cast<uint8_t>(rng.range(36, 84)), static_cast<uint8_t>(rng.range(1, 127)));
        else if (kind == 1) chroma_midi(engine, 0x80, static_cast<uint8_t>(rng.range(36, 84)), 0);
        else if (kind == 2) chroma_midi(engine, 0xB0, 64, rng.chance(1, 2) ? 127 : 0);
        else if (kind == 3) chroma_midi(engine, 0xB0, 123, 0);
        else chroma_midi(engine, 0x90, static_cast<uint8_t>(rng.range(48, 72)), static_cast<uint8_t>(rng.range(40, 120)));
        audioStats.midi++;
      }
      if (rng.chance(1, 3)) {
        if (rng.chance(1, 10)) {
          chroma_song(engine, 0.0, NAN, false);
        } else {
          if (rng.chance(1, 8)) tempo = rng.uniform(60.0, 200.0);
          if (rng.chance(1, 10)) beat = rng.uniform(0.0, 32.0);
          if (rng.chance(1, 10)) moving = !moving;
          chroma_song(engine, tempo, beat, moving);
        }
        audioStats.song++;
      }
      const int frames = BLOCKS[rng.range(0, BLOCK_COUNT - 1)];
      if (rng.chance(1, 2)) {
        chroma_render_at(engine, left.data(), right.data(), frames, now);
        audioStats.render_at++;
      } else {
        chroma_render(engine, left.data(), right.data(), frames);
        audioStats.render++;
      }
      const double dt = static_cast<double>(frames) / sampleRate;
      now += dt;
      if (moving) beat += dt * tempo / 60.0;
    }
  });

  // Control thread: all remaining single-control-thread calls in chroma_core.h.
  std::thread controlThread([&] {
    Rng rng(seed ^ 0xc071201ULL);
    char why[256];
    ChromaColour colours[CHROMA_COLOURS]{};
    float xy[64]{};
    bool isPlaying = true, clockMode = false, freshToggle = false;
    uint64_t iter = 0;
    while (!stop.load(std::memory_order_relaxed)) {
      iter++;
      setRandomParam(engine, params, rng);
      controlStats.set++;
      if (iter % 4 == 0) {
        const ParamSpec &p = params[static_cast<size_t>(rng.range(0, static_cast<int>(params.size()) - 1))];
        (void)chroma_get(engine, p.id, p.count > 1 ? rng.range(0, p.count - 1) : 0);
        controlStats.get++;
      }
      if (iter % 29 == 0) {
        chroma_begin(engine);
        controlStats.begin++;
        const int batch = rng.range(2, 6);
        for (int k = 0; k < batch; k++) {
          setRandomParam(engine, params, rng);
          controlStats.set++;
        }
        if (rng.chance(1, 2)) {
          chroma_set(engine, CHROMA_SOUND_MODE, 0, rng.range(0, 3));
          controlStats.set++;
        }
        chroma_end(engine, freshToggle);
        freshToggle = !freshToggle;
        controlStats.end++;
      }
      if (iter % 17 == 0) {
        const int axis = rng.range(0, 1);
        const char *text = FORMULAS[rng.range(0, FORMULA_COUNT - 1)];
        (void)chroma_set_formula(engine, axis, text, why, sizeof(why));
        controlStats.formula++;
      }
      if (iter % 67 == 0) {
        isPlaying = !isPlaying || rng.chance(3, 5);
        chroma_set_playing(engine, isPlaying);
        controlStats.playing++;
      }
      if (iter % 23 == 0) {
        const int pick = rng.range(0, 2);
        chroma_set_input(engine, pick == 0 ? nullptr : inputs[pick - 1]);
        controlStats.input++;
      }
      if (iter % 19 == 0) {
        chroma_set_input_level(engine, rng.uniform(0.0, 2.0), rng.chance(1, 2));
        controlStats.input_level++;
      }
      if (iter % 31 == 0) {
        (void)chroma_bus_delay(engine);
        controlStats.bus_delay++;
      }
      if (iter % 41 == 0) {
        clockMode = !clockMode;
        if (clockMode) {
          chroma_follow_clock(engine, rng.chance(4, 5));
          controlStats.follow_clock++;
          chroma_send_clock(engine, rng.chance(4, 5));
          controlStats.send_clock++;
        } else {
          chroma_follow_clock(engine, false);
          controlStats.follow_clock++;
          chroma_send_clock(engine, false);
          controlStats.send_clock++;
          chroma_host(engine, static_cast<ChromaPlays>(rng.range(0, 2)), rng.chance(1, 2), rng.chance(1, 2));
          controlStats.host++;
        }
      }
      if (iter % 25 == 0) {
        (void)chroma_clock_tempo(engine);
        controlStats.clock_tempo++;
      }
      if (iter % 37 == 0) {
        chroma_send_midi(engine, static_cast<ChromaMidiMode>(rng.range(0, 2)), rng.range(0, 15));
        controlStats.send_midi++;
      }
      if (iter % 13 == 0) {
        (void)chroma_read_colours(engine, colours);
        controlStats.read_colours++;
      }
      if (iter % 11 == 0) {
        (void)chroma_loop(engine, rng.range(0, CHROMA_POINTS - 1), xy, 32);
        controlStats.loop++;
      }
      if (iter % 15 == 0) {
        (void)chroma_step(engine);
        controlStats.step++;
      }
      if (iter % 21 == 0) {
        chroma_play_step(engine, rng.range(0, 3), rng.range(0, CHROMA_STEPS - 1));
        controlStats.play_step++;
      }
      if (iter % 17 == 0) {
        (void)chroma_playhead(engine);
        controlStats.playhead++;
      }
      if (iter % 64 == 0) std::this_thread::yield();
    }
  });

  // Reader thread: chroma_read and chroma_meter.
  std::thread readerThread([&] {
    ChromaPoint points[CHROMA_POINTS]{};
    float peak = 0, reduction = 0;
    while (!stop.load(std::memory_order_relaxed)) {
      (void)chroma_read(engine, points);
      readerStats.read++;
      chroma_meter(engine, &peak, &reduction);
      readerStats.meter++;
      rest();
    }
  });

  // Picture thread: chroma_set_picture and chroma_set_frame.
  std::thread pictureThread([&] {
    Rng rng(seed ^ 0x91c701eULL);
    double frameTime = 0.0;
    while (!stop.load(std::memory_order_relaxed)) {
      const PictureBuf &p = pics[static_cast<size_t>(rng.range(0, static_cast<int>(pics.size()) - 1))];
      if (rng.chance(2, 3)) {
        chroma_set_frame(engine, p.rgba.data(), p.w, p.h, frameTime);
        pictureStats.set_frame++;
        frameTime += rng.uniform(0.01, 0.05);
      } else {
        chroma_set_picture(engine, p.rgba.data(), p.w, p.h);
        pictureStats.set_picture++;
      }
      if (rng.chance(1, 8)) std::this_thread::yield();
    }
  });

  // Input writer thread: chroma_input_write on its own ChromaInput objects.
  std::thread inputThread([&] {
    Rng rng(seed ^ 0x10907ULL);
    std::vector<float> left(512), right(512);
    for (int k = 0; k < 512; k++) {
      left[static_cast<size_t>(k)] = static_cast<float>(std::sin(k * 0.05) * 0.25);
      right[static_cast<size_t>(k)] = static_cast<float>(std::cos(k * 0.05) * 0.25);
    }
    uint64_t iter = 0;
    while (!stop.load(std::memory_order_relaxed)) {
      ChromaInput *target = inputs[rng.range(0, 1)];
      const int frames = BLOCKS[rng.range(0, BLOCK_COUNT - 1)];
      chroma_input_write(target, left.data(), right.data(), frames, rng.uniform(0.01, 0.25), rng.chance(1, 16));
      inputStats.write++;
      if (++iter % 8 == 0) rest();
    }
  });

  // MIDI taker thread: chroma_take_midi.
  std::thread midiThread([&] {
    Rng rng(seed ^ 0x01d1ULL);
    ChromaMidi messages[64]{};
    while (!stop.load(std::memory_order_relaxed)) {
      midiStats.taken += static_cast<uint64_t>(chroma_take_midi(engine, messages, rng.range(1, 64)));
      midiStats.take_midi++;
      rest();
    }
  });

  // Clock hearing thread: chroma_hear_clock.
  std::thread clockThread([&] {
    Rng rng(seed ^ 0xc10c4ULL);
    double at = 0.0, bpm = 120.0;
    uint64_t iter = 0;
    while (!stop.load(std::memory_order_relaxed)) {
      const int phase = static_cast<int>(iter % 120);
      if (phase == 0) {
        bpm = rng.uniform(60.0, 220.0);
        chroma_hear_clock(engine, 0xFA, 0, 0, at);
      } else if (phase == 100) {
        chroma_hear_clock(engine, 0xFC, 0, 0, at);
      } else if (phase == 105) {
        const int pos = rng.range(0, 256);
        chroma_hear_clock(engine, 0xF2, static_cast<uint8_t>(pos & 127), static_cast<uint8_t>((pos >> 7) & 127), at);
      } else if (phase == 110) {
        chroma_hear_clock(engine, 0xFB, 0, 0, at);
      } else if (phase == 118) {
        chroma_hear_clock(engine, 0x00, 0, 0, at);
      } else {
        chroma_hear_clock(engine, 0xF8, 0, 0, at + rng.uniform(-0.002, 0.002));
      }
      clockStats.hear_clock++;
      at += 60.0 / (bpm * 24.0);
      iter++;
      rest();
    }
  });

  std::this_thread::sleep_for(std::chrono::duration<double>(seconds));
  stop.store(true, std::memory_order_release);

  audioThread.join();
  controlThread.join();
  readerThread.join();
  pictureThread.join();
  inputThread.join();
  midiThread.join();
  clockThread.join();

  chroma_destroy(engine);
  chroma_input_release(inputSame);
  chroma_input_release(inputResampled);

  std::printf("audio render=%llu render_at=%llu set=%llu midi=%llu song=%llu\n",
              static_cast<unsigned long long>(audioStats.render),
              static_cast<unsigned long long>(audioStats.render_at),
              static_cast<unsigned long long>(audioStats.set),
              static_cast<unsigned long long>(audioStats.midi),
              static_cast<unsigned long long>(audioStats.song));
  std::printf("control set=%llu get=%llu begin=%llu end=%llu formula=%llu playing=%llu input=%llu input_level=%llu bus_delay=%llu host=%llu follow_clock=%llu send_clock=%llu clock_tempo=%llu send_midi=%llu read_colours=%llu loop=%llu step=%llu play_step=%llu playhead=%llu\n",
              static_cast<unsigned long long>(controlStats.set),
              static_cast<unsigned long long>(controlStats.get),
              static_cast<unsigned long long>(controlStats.begin),
              static_cast<unsigned long long>(controlStats.end),
              static_cast<unsigned long long>(controlStats.formula),
              static_cast<unsigned long long>(controlStats.playing),
              static_cast<unsigned long long>(controlStats.input),
              static_cast<unsigned long long>(controlStats.input_level),
              static_cast<unsigned long long>(controlStats.bus_delay),
              static_cast<unsigned long long>(controlStats.host),
              static_cast<unsigned long long>(controlStats.follow_clock),
              static_cast<unsigned long long>(controlStats.send_clock),
              static_cast<unsigned long long>(controlStats.clock_tempo),
              static_cast<unsigned long long>(controlStats.send_midi),
              static_cast<unsigned long long>(controlStats.read_colours),
              static_cast<unsigned long long>(controlStats.loop),
              static_cast<unsigned long long>(controlStats.step),
              static_cast<unsigned long long>(controlStats.play_step),
              static_cast<unsigned long long>(controlStats.playhead));
  std::printf("reader read=%llu meter=%llu\n",
              static_cast<unsigned long long>(readerStats.read),
              static_cast<unsigned long long>(readerStats.meter));
  std::printf("pictures set_picture=%llu set_frame=%llu\n",
              static_cast<unsigned long long>(pictureStats.set_picture),
              static_cast<unsigned long long>(pictureStats.set_frame));
  std::printf("input write=%llu\n", static_cast<unsigned long long>(inputStats.write));
  std::printf("midi take_midi=%llu taken=%llu\n",
              static_cast<unsigned long long>(midiStats.take_midi),
              static_cast<unsigned long long>(midiStats.taken));
  std::printf("clock hear_clock=%llu\n", static_cast<unsigned long long>(clockStats.hear_clock));
  return 0;
}
