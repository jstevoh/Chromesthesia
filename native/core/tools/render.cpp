// The engine from the command line, for the checks (scripts/native-sound-check.mjs).
//   chroma-render sound <score> <picture.rgba> <width> <height> <out.f32>
// The score is one command a line, in time order:
//   set <key> <index> <value or choice>   formula <0|1> <text>   begin   end   fresh   play   stop
//   midi <mode> <channel>                 the scanner's notes, told as "midi": [[ms, 3 bytes]...]
//   clock <follows> <sends>   hear <second> <3 bytes>   one tempo with others; the first sample is heard at second 0,
//   heard <second>                        or at this one, as the speakers tell it
//   tap <voice> <step>, of the drone sequencer
//   host <when it plays> <keys pick> <follows>   key <3 bytes>   song <tempo> <beat> <moves>, as a host tells them
//   pitches  playhead                     tells the pitches the points play now, 0 for a quiet one, and where a score is read
//   watch                                 from here on, tells when its steps and the scans fall: the end of the buffer
//   tell <key>                            tells the setting's values as they are now
//   run <samples>                         block <samples>, the size of the buffers asked for
//   film <frames.rgba> <frames a second>  a video of pictures of that size, from now on, and once
//   follow <file>                         from now on: each block's pitches, or 0 when quiet, and places: 96 floats
//   points                                what the screen shows now, as a line of JSON
//   picture <file.rgba> <width> <height>  another one          colours   prints the picture's, as JSON
//   input open <rate> <in.f32>            a video's own sound, taken from the file piece by piece:
//   input write <frames> <ahead>          the next piece, whose last sample is due in so many seconds
//   input skip <frames> <ahead>           a piece that never comes      input go <frame>   goes on from there
//   input level <level> <through effects: 0|1>                          input close
//   chroma-render rack <score> <out.f32>
// The Rack's parts alone (scripts/native-rack-check.mjs), for the score's
//   engine | bank | section             which one plays: 2, 4 or 2 channels, a section over sines
//   dials <model> <bed> <the 16 dials, as RackSettings has them> [<from> <to> <amount>]...   models and choices by number
//   models <a> <b> <c> <d>             play <at> <voice> <hz> <level> <bright> <pan> <open> <strike>
//   bend <hz> <cents>   release   hold <voice> <open> <hz> <after>   step <voice> <at> <hz> <volume> <length>
//   run and block as above
//   wait <milliseconds>                   lets the engine's own thread make a reverb
//   chroma-render shrink <in> <width> <height> <row bytes> <0 BGRA8 | 1 RGBA half> <p3> <times> <out.rgba>
//     a large frame made small, `times` over, and the milliseconds that one took
//   chroma-render expose <in.rgba> <seconds> <out.rgba>    320 x 180 pictures, each so long after the one before, and their exposures
//   chroma-render effects <score> <in.f32> <out.f32>   a chain of effects alone, over a sound
//     effect <slot> <name> <slider>=<value>...   prepare   renew   trim <dB>   sounding <0|1>   run   block
//   chroma-render notes      MIDI notes from voices alone (note_out.hpp), a line each:
//     mode <mode> <channel>   off <ms>   taken <0|1>   voice <i> <ms> <on> <hz> <level> <strike: 0, 1, or - for none>
//   chroma-render clock      another's MIDI clock alone (clock_in.hpp), a line each, in time order. Tells [tempo, beat] for each `at`:
//     hear <second> <status> <a> <b>   at <second>   forget
//   chroma-render sliders    every effect's sliders and their usual values, as JSON
//   chroma-render formulas   one formula a line, each as "text" or "point <t i n w h>" first;
//                            answers "= value" or "! what is wrong"
//   chroma-render surface <picture.rgba> <width> <height>   a place in it a line, as "x y";
//                            answers with its edges, texture and size
//   chroma-render room <seconds> <decay> <brightness> <seed> <out.f32>      a reverb's impulse
//   chroma-render convolve <in.f32> <impulse.f32> <block> <out.f32>         sound through a reverb
//   chroma-render master <score> <in.f32> <seed> <out.f32>                  sound through the master bus
//     its score: block, run, and  effects <reverb> <compression> <saturation> <filter>
//     level <volume> <heard: 0|1>   ceiling <dB>
// Sounds are 32-bit floats at 48 kHz, left and right in turn.
#include "chroma_core.h"
#include "clock_in.hpp"
#include "convolver.hpp"
#include "effects.hpp"
#include "formula.hpp"
#include "master.hpp"
#include "note_out.hpp"
#include "rack.hpp"
#include "rack_section.hpp"
#include "surface.hpp"
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <iostream>
#include <new>
#include <sstream>
#include <thread>
#include <utility>

// Counts what is taken and given back, to show that the audio thread does neither.
static thread_local long memory = 0; // this thread's, which is the one that renders
void *operator new(size_t n) { memory++; if (void *p = std::malloc(n ? n : 1)) return p; throw std::bad_alloc(); }
void operator delete(void *p) noexcept { memory++; std::free(p); }
void operator delete(void *p, size_t) noexcept { memory++; std::free(p); }

static int idOf(const std::string &key) {
  for (int i = 0; i < chroma_param_count(); i++) if (key == chroma_param_info(i).key) return i;
  std::cerr << "no parameter " << key << "\n";
  std::exit(2);
}
static double valueOf(int id, const std::string &text) {
  for (int n = 0; const char *name = chroma_param_choice(id, n); n++) if (text == name) return n;
  char *end = nullptr;
  const double v = std::strtod(text.c_str(), &end);
  if (end == text.c_str()) { std::cerr << "no choice " << text << "\n"; std::exit(2); }
  return v;
}

static int formulas() {
  double p[5] = {2.5, 3, 16, 320, 180};
  for (std::string line; std::getline(std::cin, line);) {
    if (line.rfind("point ", 0) == 0) { std::istringstream in(line.substr(6)); for (double &v : p) in >> v; continue; }
    std::string text; // \n and \\ are escaped, so that any text fits on a line
    for (size_t k = 0; k < line.size(); k++) if (line[k] == '\\' && k + 1 < line.size()) { const char c = line[++k]; text += c == 'n' ? '\n' : c == 'r' ? '\r' : c; } else text += line[k];
    try { std::printf("= %.17g\n", chroma::Formula::parse(text).at(p[0], p[1], p[2], p[3], p[4])); }
    catch (const chroma::FormulaError &e) { std::printf("! %s\n", e.what()); }
  }
  return 0;
}

static int surface(const char *path, int w, int h) {
  std::ifstream in(path, std::ios::binary);
  const std::string rgba((std::istreambuf_iterator<char>(in)), {});
  if (w < 1 || h < 1 || rgba.size() != static_cast<size_t>(w) * static_cast<size_t>(h) * 4) { std::cerr << "a picture of another size\n"; return 2; }
  for (int x, y; std::cin >> x >> y;) {
    const chroma::Surface s = chroma::surfaceAt(reinterpret_cast<const uint8_t *>(rgba.data()), w, h, std::clamp(x, 0, w - 1), std::clamp(y, 0, h - 1));
    std::printf("%.17g %.17g %.17g\n", s.edges, s.texture, s.size);
  }
  return 0;
}

static constexpr const char *SLOT_NAMES[] = {"character", "movement", "diffusion", "texture"};

static int sliders() {
  for (int s = 0; s < chroma::EFFECT_SLOTS; s++) {
    std::printf("%s\"%s\":{", s ? "," : "{", SLOT_NAMES[s]);
    for (int e = 0; e < chroma::EFFECTS; e++) {
      std::printf("%s\"%s\":[", e ? "," : "", chroma::effectName(s, e));
      for (int k = 0; const auto *slider = chroma::effectSlider(s, e, k); k++) std::printf("%s[\"%s\",%g]", k ? "," : "", slider->key, slider->usual);
      std::printf("]");
    }
    std::printf("}");
  }
  std::printf("}\n");
  return 0;
}

static chroma::Stereo readSound(const char *path) {
  std::ifstream in(path, std::ios::binary);
  if (!in) { std::cerr << "no " << path << "\n"; std::exit(2); }
  chroma::Stereo s;
  for (float x[2]; in.read(reinterpret_cast<char *>(x), sizeof x);) { s.left.push_back(x[0]); s.right.push_back(x[1]); }
  return s;
}
static void writeSound(const char *path, const chroma::Stereo &s) {
  std::ofstream out(path, std::ios::binary);
  for (size_t k = 0; k < s.left.size(); k++) { const float x[2] = {s.left[k], s.right[k]}; out.write(reinterpret_cast<const char *>(x), sizeof x); }
}

/// What rendering took: the share of the time there is, the worst buffer's, and memory calls.
struct Cost {
  double spent = 0, worst = 0;
  long total = 0, memoryCalls = 0;
  template <class F> void time(int frames, F render) {
    const long before = memory;
    const auto t = std::chrono::steady_clock::now();
    render();
    const double took = std::chrono::duration<double>(std::chrono::steady_clock::now() - t).count();
    memoryCalls += memory - before;
    spent += took; if (frames) worst = std::max(worst, took / (frames / 48000.0)); total += frames;
  }
  void tell(const std::string &more = "") const { std::printf("{\"load\": %.5f, \"worst\": %.4f, \"memory\": %ld%s}\n", total ? spent / (static_cast<double>(total) / 48000) : 0, worst, memoryCalls, more.c_str()); }
};

/// Takes what waits, as a JSON list's items.
template <class F> static void takeMidi(std::string &to, F take) {
  ChromaMidi some[64];
  for (int n; (n = take(some, 64)) > 0;) for (int k = 0; k < n; k++) {
    char text[80];
    std::snprintf(text, sizeof text, "%s[%.6f,%d,%d,%d]", to.empty() ? "" : ",", some[k].at * 1000, some[k].bytes[0], some[k].bytes[1], some[k].bytes[2]);
    to += text;
  }
}

static int notes() {
  const auto out = std::make_unique<chroma::NoteOut>();
  std::string told;
  double last = 0;
  bool taken = true;
  for (std::string line; std::getline(std::cin, line);) {
    std::istringstream in(line);
    std::string what, strike;
    in >> what;
    if (what == "mode") { int mode, channel; in >> mode >> channel; out->set(mode, channel); out->refresh(last); }
    else if (what == "off") { in >> last; out->allOff(last); }
    else if (what == "taken") in >> taken; // 0: nobody takes the messages
    else if (what == "voice") {
      int i; bool on; double hz, level;
      in >> i >> last >> on >> hz >> level >> strike;
      out->voice(i, last, on, hz, level, strike == "-" ? std::nullopt : std::optional(strike == "1"));
    } else { std::cerr << "no command " << what << "\n"; return 2; }
    if (taken) takeMidi(told, [&](ChromaMidi *to, int most) { return out->take(to, most); });
  }
  std::printf("[%s]\n", told.c_str());
  return 0;
}

static int effects(char **argv) {
  using namespace chroma;
  std::ifstream score(argv[0]), sound(argv[1], std::ios::binary);
  const std::string bytes((std::istreambuf_iterator<char>(sound)), {});
  std::vector<float> both(bytes.size() / sizeof(float));
  if (!score || both.empty()) { std::cerr << "no score or no sound\n"; return 2; }
  std::memcpy(both.data(), bytes.data(), both.size() * sizeof(float));
  EffectChain chain(std::make_shared<const EffectShare>(48000, std::make_shared<const Waves>(48000), false));
  EffectSettings settings;
  Sample clock = 0;
  long block = 512;
  Cost cost;
  for (std::string line; std::getline(score, line);) {
    std::istringstream in(line);
    std::string what, slot, name;
    in >> what;
    if (what == "effect") {
      in >> slot >> name;
      int s = 0, e = 0;
      while (s < EFFECT_SLOTS && slot != SLOT_NAMES[s]) s++;
      while (effectName(s, e) && name != effectName(s, e)) e++;
      if (!effectName(s, e)) { std::cerr << "no effect " << slot << " " << name << "\n"; return 2; }
      EffectSettings::Slot &to = settings.slots[s];
      to = {};
      to.effect = e;
      for (int k = 0; const auto *slider = effectSlider(s, e, k); k++) to.sliders[k] = slider->usual;
      for (std::string given; in >> given;) {
        const size_t cut = given.find('=');
        int k = 0;
        while (effectSlider(s, e, k) && given.substr(0, cut) != effectSlider(s, e, k)->key) k++;
        if (cut == std::string::npos || !effectSlider(s, e, k)) { std::cerr << "no slider " << given << "\n"; return 2; }
        to.sliders[k] = std::strtod(given.c_str() + cut + 1, nullptr);
      }
    } else if (what == "renew") chain.renew();
    else if (what == "prepare") chain.prepare(settings); // the reverb for the effects as they are now
    else if (what == "trim") { double db; in >> db; const double gain = std::pow(10, db / 20); if (clock) chain.setTrim(gain, clock); else chain.jumpTrim(gain); }
    else if (what == "sounding") { bool on; in >> on; chain.setSounding(on); }
    else if (what == "block") in >> block;
    else if (what == "run") {
      long n; in >> n;
      for (long left = n; left > 0;) {
        float l[BLOCK], r[BLOCK];
        const int m = static_cast<int>(std::min({left, block - (n - left) % block, static_cast<long>(BLOCK - clock % BLOCK)}));
        float *x = both.data() + 2 * clock;
        if (static_cast<size_t>(2 * (clock + m)) > both.size()) { std::cerr << "the sound is too short\n"; return 2; }
        for (int k = 0; k < m; k++) { l[k] = x[2 * k]; r[k] = x[2 * k + 1]; }
        cost.time(m, [&] { chain.set(settings, clock); chain.render(l, r, clock, m); });
        for (int k = 0; k < m; k++) { x[2 * k] = l[k]; x[2 * k + 1] = r[k]; }
        clock += m; left -= m;
      }
    } else if (!what.empty()) { std::cerr << "no command " << what << "\n"; return 2; }
  }
  std::ofstream(argv[2], std::ios::binary).write(reinterpret_cast<const char *>(both.data()), static_cast<std::streamsize>(static_cast<size_t>(2 * clock) * sizeof(float)));
  cost.tell();
  return 0;
}

static int convolve(const char *in, const char *impulse, int block, const char *out) {
  chroma::Stereo s = readSound(in);
  chroma::Convolver reverb(std::make_shared<const chroma::Impulse>(readSound(impulse), 48000));
  Cost cost;
  for (size_t k = 0; k < s.left.size(); k += static_cast<size_t>(block)) {
    const int n = static_cast<int>(std::min(static_cast<size_t>(block), s.left.size() - k));
    cost.time(n, [&] { reverb.render(&s.left[k], &s.right[k], &s.left[k], &s.right[k], n); });
  }
  writeSound(out, s);
  cost.tell();
  return 0;
}

static int master(const char *path, const char *in, uint32_t seed, const char *out) {
  std::ifstream score(path);
  chroma::Stereo s = readSound(in);
  chroma::Master bus(48000, std::make_shared<const chroma::Impulse>(chroma::Master::room(48000, seed), 48000));
  Cost cost;
  chroma::Sample clock = 0;
  int block = 512;
  for (std::string line; std::getline(score, line);) {
    std::istringstream at(line);
    std::string what;
    at >> what;
    if (what == "block") at >> block;
    else if (what == "effects") { chroma::MasterEffects e{}; at >> e.reverbSend >> e.compression >> e.saturation >> e.filterCutoff; bus.setEffects(e, clock); }
    else if (what == "level") { double volume; bool heard; at >> volume >> heard; bus.setLevel(volume, heard, clock); }
    else if (what == "ceiling") { double db; at >> db; bus.setCeiling(db); }
    else if (what == "run") {
      chroma::Sample n; at >> n;
      const chroma::Sample end = std::min(clock + n, static_cast<chroma::Sample>(s.left.size()));
      while (clock < end) {
        const int m = static_cast<int>(std::min<chroma::Sample>(block, end - clock));
        cost.time(m, [&] {
          for (int k = 0; k < m;) { // as the engine does: at most BLOCK at once
            const int some = std::min(chroma::BLOCK, m - k);
            bus.render(&s.left[static_cast<size_t>(clock + k)], &s.right[static_cast<size_t>(clock + k)], clock + k, some);
            k += some;
          }
        });
        clock += m;
      }
    } else { std::cerr << "no command " << what << "\n"; return 2; }
  }
  writeSound(out, s);
  cost.tell();
  return 0;
}

static int rack(const char *from, const char *to) {
  using namespace chroma;
  constexpr double RATE = 48000;
  std::ifstream score(from);
  std::ofstream out(to, std::ios::binary);
  RackEngine engine(RATE);
  RackBank bank(RATE);
  RackSection section(RATE);
  RackSettings dials;
  RackBank::Models models{RackModel::none, RackModel::none, RackModel::none, RackModel::none};
  std::string part;
  double pitch[4] = {110, 110, 110, 110}, turned[4]{};
  Sample clock = 0;
  long block = BLOCK;
  double spent = 0;
  bool changed = false;
  for (std::string line; std::getline(score, line);) {
    std::istringstream in(line);
    std::string what;
    in >> what;
    // Dials and models in a row are one change.
    if (changed && what != "dials" && what != "models") {
      changed = false;
      if (part == "engine") engine.set(dials); else if (part == "bank") bank.set(models, dials); else section.set(models, dials, clock);
    }
    if (what == "engine" || what == "bank" || what == "section") part = what;
    else if (what == "dials") {
      int model, bed, a, b;
      dials = {};
      in >> model >> bed;
      dials.model = static_cast<RackModel>(model); dials.bed = static_cast<RackModel>(bed);
      for (double *d : {&dials.timbre, &dials.tone, &dials.attack, &dials.decay, &dials.hold, &dials.body, &dials.drift, &dials.level, &dials.strum, &dials.space,
             &dials.size, &dials.shimmer, &dials.echo, &dials.echoTime, &dials.echoFeedback, &dials.rate}) in >> *d;
      for (Cable &c : dials.cables) if (in >> a >> b >> c.amount) { c.from = static_cast<CableFrom>(a); c.to = static_cast<CableTo>(b); }
      changed = true;
    } else if (what == "models") { for (RackModel &m : models) { int x; in >> x; m = static_cast<RackModel>(x); } changed = true; }
    else if (what == "play") { RackEvent e; in >> e.at >> e.voice >> e.hz >> e.level >> e.bright >> e.pan >> e.open >> e.strike; if (part == "engine") engine.push(e); else bank.push(e); }
    else if (what == "bend") { double hz, cents; in >> hz >> cents; bank.bend(hz, cents); section.bend(hz, cents); }
    else if (what == "release") { engine.release(); bank.release(); section.release(); }
    else if (what == "hold") { int i; bool open; double hz, after; in >> i >> open >> hz >> after; pitch[i] = hz; section.hold(i, open, hz, clock, after); }
    else if (what == "step") { int i; double at, hz, volume, length; in >> i >> at >> hz >> volume >> length; pitch[i] = hz; section.step(i, at * RATE, hz, volume, length); }
    else if (what == "block") in >> block;
    else if (what == "run") {
      long n; in >> n;
      const auto t = std::chrono::steady_clock::now();
      for (long asked = std::min(block, n); n > 0;) { // as the engine cuts what a host asks for
        const int m = static_cast<int>(std::min<Sample>(asked, BLOCK - clock % BLOCK));
        float x[4][BLOCK]{};
        float *const sides[4] = {x[0], x[1], x[2], x[3]};
        const int channels = part == "bank" ? 4 : 2;
        if (part == "engine") engine.process(x[0], x[1], clock, m);
        else if (part == "bank") bank.process(sides, clock, m);
        else {
          section.voices(clock, m);
          for (int i = 0; i < 4; i++) for (int k = 0; k < m; k++) {
            turned[i] = std::fmod(turned[i] + pitch[i] / RATE, 1);
            x[i & 1][k] += static_cast<float>(0.3 * std::sin(TAU * turned[i])) * section.oscillator(i)[k] + section.sound(i)[k];
          }
          section.space(x[0], x[1], clock, m);
        }
        for (int k = 0; k < m; k++) for (int c = 0; c < channels; c++) out.write(reinterpret_cast<const char *>(&x[c][k]), sizeof(float));
        clock += m; n -= m; asked -= m;
        if (!asked) asked = std::min(block, n);
      }
      spent += std::chrono::duration<double>(std::chrono::steady_clock::now() - t).count();
    } else if (!what.empty()) { std::cerr << "no command " << what << "\n"; return 2; }
  }
  std::printf("{\"load\": %.4f}\n", spent / (static_cast<double>(clock) / RATE));
  return 0;
}

static int clocked() {
  chroma::ClockIn in;
  std::cout.precision(12);
  std::string line, what;
  bool first = true;
  std::cout << "[";
  while (std::getline(std::cin, line)) {
    std::istringstream w(line);
    double second = 0;
    int status = 0, a = 0, b = 0;
    if (!(w >> what)) continue;
    if (what == "forget") { in.forget(); continue; }
    w >> second;
    if (what == "hear") { w >> status >> a >> b; in.hear(static_cast<uint8_t>(status), static_cast<uint8_t>(a), static_cast<uint8_t>(b), second); continue; }
    const auto song = in.at(second);
    std::cout << (std::exchange(first, false) ? "" : ",") << "[" << song.tempo << ",";
    if (song.moves) std::cout << song.beat; else std::cout << "null";
    std::cout << "," << in.tempo() << "]";
  }
  std::cout << "]\n";
  return 0;
}

static std::string readBytes(const char *path) {
  std::ifstream in(path, std::ios::binary);
  return {std::istreambuf_iterator<char>(in), {}};
}

static int shrink(char **argv) {
  const std::string frame = readBytes(argv[0]);
  const int w = std::atoi(argv[1]), h = std::atoi(argv[2]), times = std::max(1, std::atoi(argv[6]));
  const size_t row = static_cast<size_t>(std::atoll(argv[3]));
  if (frame.size() < row * static_cast<size_t>(h)) { std::cerr << "the frame is too short\n"; return 2; }
  std::vector<uint8_t> small(320 * 180 * 4);
  std::vector<double> took;
  for (int k = 0; k < times; k++) {
    const auto t = std::chrono::steady_clock::now();
    if (!chroma_shrink(frame.data(), w, h, row, static_cast<ChromaPixels>(std::atoi(argv[4])), std::atoi(argv[5]) != 0, small.data(), 320, 180)) { std::printf("{\"refused\": true}\n"); return 0; }
    took.push_back(std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t).count());
  }
  std::sort(took.begin(), took.end());
  std::ofstream(argv[7], std::ios::binary).write(reinterpret_cast<const char *>(small.data()), static_cast<std::streamsize>(small.size()));
  std::printf("{\"ms\": %.3f}\n", took[took.size() / 2]);
  return 0;
}

static int expose(const char *in, double seconds, const char *out) {
  constexpr size_t EACH = 320 * 180 * 4;
  std::string all = readBytes(in);
  std::printf("[");
  double exposure = 0;
  for (size_t k = 0; k < all.size() / EACH; k++) std::printf(k ? ",%.4f" : "%.4f", exposure = chroma_expose(reinterpret_cast<uint8_t *>(all.data()) + k * EACH, 320, 180, seconds, exposure));
  std::printf("]\n");
  std::ofstream(out, std::ios::binary).write(all.data(), static_cast<std::streamsize>(all.size()));
  return 0;
}

int main(int argc, char **argv) {
  if (argc == 5 && !std::strcmp(argv[1], "expose")) return expose(argv[2], std::atof(argv[3]), argv[4]);
  if (argc == 10 && !std::strcmp(argv[1], "shrink")) return shrink(argv + 2);
  if (argc == 2 && !std::strcmp(argv[1], "sliders")) return sliders();
  if (argc == 2 && !std::strcmp(argv[1], "notes")) return notes();
  if (argc == 2 && !std::strcmp(argv[1], "clock")) return clocked();
  if (argc == 5 && !std::strcmp(argv[1], "effects")) return effects(argv + 2);
  if (argc == 2 && !std::strcmp(argv[1], "formulas")) return formulas();
  if (argc == 5 && !std::strcmp(argv[1], "surface")) return surface(argv[2], std::atoi(argv[3]), std::atoi(argv[4]));
  if (argc == 7 && !std::strcmp(argv[1], "room")) { writeSound(argv[6], chroma::roomImpulse(48000, std::atof(argv[2]), std::atof(argv[3]), std::atof(argv[4]), static_cast<uint32_t>(std::strtoul(argv[5], nullptr, 10)))); return 0; }
  if (argc == 6 && !std::strcmp(argv[1], "master")) return master(argv[2], argv[3], static_cast<uint32_t>(std::strtoul(argv[4], nullptr, 10)), argv[5]);
  if (argc == 6 && !std::strcmp(argv[1], "convolve")) return convolve(argv[2], argv[3], std::max(1, std::atoi(argv[4])), argv[5]);
  if (argc == 4 && !std::strcmp(argv[1], "rack")) return rack(argv[2], argv[3]);
  if (argc != 7 || std::strcmp(argv[1], "sound")) { std::cerr << "see the top of tools/render.cpp\n"; return 2; }
  std::ifstream score(argv[2]), pixels(argv[3], std::ios::binary);
  const std::string rgba((std::istreambuf_iterator<char>(pixels)), {});
  const int w = std::atoi(argv[4]), h = std::atoi(argv[5]);
  if (!score || rgba.size() != static_cast<size_t>(w) * static_cast<size_t>(h) * 4) { std::cerr << "no score, or a picture of another size\n"; return 2; }
  ChromaEngine *engine = chroma_create(48000);
  chroma_set_picture(engine, reinterpret_cast<const uint8_t *>(rgba.data()), w, h);
  std::ofstream out(argv[6], std::ios::binary);
  std::vector<float> left(48000), right(48000), both(96000);
  int block = 512;
  Cost cost;
  std::string film;
  std::ofstream follow;
  double fps = 0, seeing = 0, slowest = 0;
  long done = 0, filmFrom = 0;
  size_t shown = 0;
  const size_t frame = rgba.size();
  ChromaInput *input = nullptr;
  chroma::Stereo given;
  size_t next = 0;
  bool fresh = false;
  std::string midi;
  bool watching = false, moves = false;
  double tempo = -1, beat = 0; // a host's song
  double heard = -1; // the second the first sample is heard at
  long clock = 0;
  int step = -1;
  float place = -1;
  std::ostringstream steps, scans, told; // JSON lists, each with a comma in front of every item
  for (std::ostringstream *list : {&steps, &scans, &told}) list->precision(12);
  for (std::string line; std::getline(score, line);) {
    std::istringstream in(line);
    std::string what, key, value;
    in >> what;
    if (what == "set") { int index; in >> key >> index >> std::ws; std::getline(in, value); const int id = idOf(key); chroma_set(engine, id, index, valueOf(id, value)); }
    else if (what == "formula") { int axis; char why[256]; in >> axis >> std::ws; std::getline(in, value); if (!chroma_set_formula(engine, axis, value.c_str(), why, sizeof why)) { std::cerr << why << "\n"; return 2; } }
    else if (what == "begin") chroma_begin(engine);
    else if (what == "end") chroma_end(engine, false);
    else if (what == "fresh") chroma_end(engine, true);
    else if (what == "play") chroma_set_playing(engine, true);
    else if (what == "stop") chroma_set_playing(engine, false);
    else if (what == "points") {
      ChromaPoint points[CHROMA_POINTS];
      chroma_read(engine, points);
      std::printf("{\"playhead\": %.6f, \"points\": [", chroma_playhead(engine));
      for (int i = 0, n = 0; i < CHROMA_POINTS; i++) if (points[i].shown) std::printf("%s{\"x\": %.6f, \"y\": %.6f, \"hz\": %.4f}", n++ ? ", " : "", points[i].x, points[i].y, points[i].hz);
      std::printf("]}\n");
    }
    else if (what == "picture") {
      std::string file; int pw, ph; in >> file >> pw >> ph;
      std::ifstream next(file, std::ios::binary);
      const std::string bytes((std::istreambuf_iterator<char>(next)), {});
      if (pw < 1 || ph < 1 || bytes.size() != static_cast<size_t>(pw) * static_cast<size_t>(ph) * 4) { std::cerr << "no picture " << file << "\n"; return 2; }
      const auto t = std::chrono::steady_clock::now();
      chroma_set_picture(engine, reinterpret_cast<const uint8_t *>(bytes.data()), pw, ph);
      std::printf("{\"pictureMs\": %.3f}\n", std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t).count());
    }
    else if (what == "colours") {
      ChromaColour c[CHROMA_COLOURS];
      const int n = chroma_read_colours(engine, c);
      std::printf("{\"colours\": [");
      for (int k = 0; k < n; k++) std::printf("%s{\"rgb\": [%d, %d, %d], \"share\": %.4f, \"instrument\": \"%s\"}", k ? ", " : "", c[k].red, c[k].green, c[k].blue, static_cast<double>(c[k].share), c[k].instrument);
      std::printf("]}\n");
    }
    else if (what == "midi") { int mode, channel; in >> mode >> channel; chroma_send_midi(engine, static_cast<ChromaMidiMode>(mode), channel); }
    else if (what == "host") { int plays; bool picks, follows; in >> plays >> picks >> follows; chroma_host(engine, static_cast<ChromaPlays>(plays), picks, follows); }
    else if (what == "key") { int s, a, b; in >> s >> a >> b; chroma_midi(engine, static_cast<uint8_t>(s), static_cast<uint8_t>(a), static_cast<uint8_t>(b)); }
    else if (what == "heard") in >> heard;
    else if (what == "clock") { bool follows, sends; in >> follows >> sends; chroma_follow_clock(engine, follows); chroma_send_clock(engine, sends); }
    else if (what == "hear") { double at; int s, a, b; in >> at >> s >> a >> b; chroma_hear_clock(engine, static_cast<uint8_t>(s), static_cast<uint8_t>(a), static_cast<uint8_t>(b), at); }
    else if (what == "pitches") { // the points' own, 0 for one that is quiet
      ChromaPoint points[CHROMA_POINTS];
      chroma_read(engine, points);
      for (int k = 0; k < CHROMA_POINTS; k++) told << (k ? "," : ",[") << points[k].hz;
      told << "]";
    }
    else if (what == "playhead") told << "," << chroma_playhead(engine);
    else if (what == "song") in >> tempo >> beat >> moves;
    else if (what == "tap") { int voice, nth; in >> voice >> nth; chroma_play_step(engine, voice, nth); }
    else if (what == "watch") { ChromaPoint points[CHROMA_POINTS]; chroma_read(engine, points); place = points[0].x; watching = true; }
    else if (what == "tell") {
      in >> key;
      const ChromaParamInfo info = chroma_param_info(idOf(key));
      for (int k = 0; k < info.count; k++) told << (k ? "," : ",[") << chroma_get(engine, info.id, k);
      told << "]";
    }
    else if (what == "wait") { int ms; in >> ms; std::this_thread::sleep_for(std::chrono::milliseconds(ms)); }
    else if (what == "block") in >> block;
    else if (what == "film") { in >> key >> fps; std::ifstream file(key, std::ios::binary); film.assign(std::istreambuf_iterator<char>(file), {}); shown = 0; filmFrom = done; }
    else if (what == "follow") { in >> key; follow.open(key, std::ios::binary); }
    else if (what == "input") {
      in >> key;
      if (key == "open") { double hz; in >> hz >> value; given = readSound(value.c_str()); next = 0; chroma_input_release(input); input = chroma_input_create(engine, hz); chroma_set_input(engine, input); }
      else if (key == "close") chroma_set_input(engine, nullptr);
      else if (key == "level") { double level; bool through; in >> level >> through; chroma_set_input_level(engine, level, through); }
      else if (key == "go") { in >> next; fresh = true; }
      else {
        int n; double ahead; in >> n >> ahead;
        if (next + static_cast<size_t>(n) > given.left.size()) { given.left.resize(next + static_cast<size_t>(n)); given.right.resize(given.left.size()); }
        if (key == "write") { cost.time(0, [&] { chroma_input_write(input, &given.left[next], &given.right[next], n, ahead, fresh); }); fresh = false; }
        else fresh = true; // the next is not the one after this
        next += static_cast<size_t>(n);
      }
    }
    else if (what == "run") {
      long n; in >> n;
      for (long k = 0; k < n; k += block) {
        const int m = static_cast<int>(std::min<long>(block, n - k));
        for (; (shown + 1) * frame <= film.size() && static_cast<double>(shown) * 48000 / fps <= static_cast<double>(done - filmFrom); shown++) {
          const auto t = std::chrono::steady_clock::now();
          chroma_set_frame(engine, reinterpret_cast<const uint8_t *>(film.data()) + shown * frame, w, h, static_cast<double>(shown) / fps);
          const double took = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t).count();
          seeing += took; slowest = std::max(slowest, took);
        }
        done += m;
        if (tempo >= 0) chroma_song(engine, tempo, beat, moves);
        if (moves) beat += m / 48000.0 * tempo / 60;
        cost.time(m, [&] { if (heard < 0) chroma_render(engine, left.data(), right.data(), m); else chroma_render_at(engine, left.data(), right.data(), m, heard + static_cast<double>(clock) / 48000); });
        if (follow.is_open()) {
          ChromaPoint at[CHROMA_POINTS];
          chroma_read(engine, at);
          for (const ChromaPoint &p : at) { const float x[3] = {p.hz, p.x, p.y}; follow.write(reinterpret_cast<const char *>(x), sizeof x); }
        }
        takeMidi(midi, [&](ChromaMidi *to, int most) { return chroma_take_midi(engine, to, most); });
        clock += m;
        if (watching) {
          ChromaPoint points[CHROMA_POINTS];
          chroma_read(engine, points);
          if (points[0].x != place) scans << ",[" << clock << "," << (place = points[0].x) << "]";
          if (chroma_step(engine) != step) steps << ",[" << clock << "," << (step = chroma_step(engine)) << "]";
        }
        for (int j = 0; j < m; j++) { both[2 * static_cast<size_t>(j)] = left[static_cast<size_t>(j)]; both[2 * static_cast<size_t>(j) + 1] = right[static_cast<size_t>(j)]; }
        out.write(reinterpret_cast<const char *>(both.data()), static_cast<std::streamsize>(static_cast<size_t>(m) * 2 * sizeof(float)));
      }
    } else if (!what.empty()) { std::cerr << "no command " << what << "\n"; return 2; }
  }
  if (shown) std::fprintf(stderr, "{\"frames\": %zu, \"ms\": %.3f, \"slowest\": %.3f}\n", shown, seeing / static_cast<double>(shown), slowest);
  chroma_input_release(input);
  const auto listed = [](const std::ostringstream &list) { return "[" + (list.str().empty() ? "" : list.str().substr(1)) + "]"; };
  cost.tell(", \"steps\": " + listed(steps) + ", \"scans\": " + listed(scans) + ", \"told\": " + listed(told) + ", \"midi\": [" + midi + "], \"delay\": " + std::to_string(chroma_bus_delay(engine)));
  chroma_destroy(engine);
}
