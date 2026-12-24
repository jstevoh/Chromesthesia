// The engine from the command line, for the checks (scripts/native-sound-check.mjs).
//   chroma-render sound <score> <picture.rgba> <width> <height> <out.f32>
// The score is one command a line, in time order:
//   set <key> <index> <value or choice>   formula <0|1> <text>   begin   end   fresh   play   stop
//   run <samples>                         block <samples>, the size of the buffers asked for
//   chroma-render formulas   one formula a line, each as "text" or "point <t i n w h>" first;
//                            answers "= value" or "! what is wrong"
#include "chroma_core.h"
#include "formula.hpp"
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <iostream>
#include <sstream>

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

int main(int argc, char **argv) {
  if (argc == 2 && !std::strcmp(argv[1], "formulas")) return formulas();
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
  long total = 0;
  double spent = 0, worst = 0;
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
        const auto t = std::chrono::steady_clock::now();
        chroma_render(engine, left.data(), right.data(), m);
        const double took = std::chrono::duration<double>(std::chrono::steady_clock::now() - t).count();
        spent += took; worst = std::max(worst, took / (m / 48000.0)); total += m;
        for (int j = 0; j < m; j++) { both[2 * static_cast<size_t>(j)] = left[static_cast<size_t>(j)]; both[2 * static_cast<size_t>(j) + 1] = right[static_cast<size_t>(j)]; }
        out.write(reinterpret_cast<const char *>(both.data()), static_cast<std::streamsize>(static_cast<size_t>(m) * 2 * sizeof(float)));
      }
    } else if (!what.empty()) { std::cerr << "no command " << what << "\n"; return 2; }
  }
  std::printf("{\"load\": %.4f, \"worst\": %.4f}\n", total ? spent / (static_cast<double>(total) / 48000) : 0, worst); // of the time there is
  chroma_destroy(engine);
}
