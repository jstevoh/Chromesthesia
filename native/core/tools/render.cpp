// The engine from the command line, for the checks (scripts/native-sound-check.mjs).
//   chroma-render sound <score> <picture.rgba> <width> <height> <out.f32>
// The score is one command a line, in time order:
//   set <key> <index> <value or choice>   formula <0|1> <text>   begin   end   fresh   play   stop
//   run <samples>                         block <samples>, the size of the buffers asked for
//   chroma-render formulas   one formula a line, each as "text" or "point <t i n w h>" first;
//                            answers "= value" or "! what is wrong"
//   chroma-render room <seconds> <decay> <brightness> <seed> <out.f32>      a reverb's impulse
//   chroma-render convolve <in.f32> <impulse.f32> <block> <out.f32>         sound through a reverb
//   chroma-render master <score> <in.f32> <seed> <out.f32>                  sound through the master bus
//     its score: block, run, and  effects <reverb> <compression> <saturation> <filter>
//     level <volume> <heard: 0|1>   ceiling <dB>
// Sounds are 32-bit floats at 48 kHz, left and right in turn.
#include "chroma_core.h"
#include "convolver.hpp"
#include "formula.hpp"
#include "master.hpp"
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <iostream>
#include <new>
#include <sstream>

// Counts what is taken and given back, to show that the audio thread does neither.
static long memory = 0;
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
    spent += took; worst = std::max(worst, took / (frames / 48000.0)); total += frames;
  }
  void tell() const { std::printf("{\"load\": %.5f, \"worst\": %.4f, \"memory\": %ld}\n", total ? spent / (static_cast<double>(total) / 48000) : 0, worst, memoryCalls); }
};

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

int main(int argc, char **argv) {
  if (argc == 2 && !std::strcmp(argv[1], "formulas")) return formulas();
  if (argc == 7 && !std::strcmp(argv[1], "room")) { writeSound(argv[6], chroma::roomImpulse(48000, std::atof(argv[2]), std::atof(argv[3]), std::atof(argv[4]), static_cast<uint32_t>(std::strtoul(argv[5], nullptr, 10)))); return 0; }
  if (argc == 6 && !std::strcmp(argv[1], "master")) return master(argv[2], argv[3], static_cast<uint32_t>(std::strtoul(argv[4], nullptr, 10)), argv[5]);
  if (argc == 6 && !std::strcmp(argv[1], "convolve")) return convolve(argv[2], argv[3], std::max(1, std::atoi(argv[4])), argv[5]);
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
    else if (what == "block") in >> block;
    else if (what == "run") {
      long n; in >> n;
      for (long k = 0; k < n; k += block) {
        const int m = static_cast<int>(std::min<long>(block, n - k));
        cost.time(m, [&] { chroma_render(engine, left.data(), right.data(), m); });
        for (int j = 0; j < m; j++) { both[2 * static_cast<size_t>(j)] = left[static_cast<size_t>(j)]; both[2 * static_cast<size_t>(j) + 1] = right[static_cast<size_t>(j)]; }
        out.write(reinterpret_cast<const char *>(both.data()), static_cast<std::streamsize>(static_cast<size_t>(m) * 2 * sizeof(float)));
      }
    } else if (!what.empty()) { std::cerr << "no command " << what << "\n"; return 2; }
  }
  cost.tell();
  chroma_destroy(engine);
}
