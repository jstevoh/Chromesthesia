// The Rack's echo and reverb: src/rack/space.ts, shared by all its voices.
//
// The echo is a tape-like ping-pong: each repeat is a little darker, a little saturated and
// a little out of tune. The reverb is eight delays feeding each other (a feedback delay
// network), four of them slowly moving so no note leaves a metallic ring, with an optional
// octave-up shimmer fed back into it.
#pragma once
#include "rack_settings.hpp"
#include <vector>

namespace chroma {

class RackSpace {
public:
  explicit RackSpace(double rate);
  void clear();
  /// Nothing goes in or rings: it costs nothing, and passes on what it is given.
  bool asleep() const { return quiet > REST * rate; }
  /// Adds the echo and the reverb, in place. The samples must lie within one BLOCK, and `s` is
  /// read at its start.
  void process(float *left, float *right, Sample from, int n, const RackSettings &s);

private:
  static constexpr int LINES = 8, SHIMMER = 8192;
  static constexpr double REST = 2.5; // s: past the longest echo
  class Diffuser {
  public:
    Diffuser(double length, double feed) : buffer(static_cast<size_t>(std::max(1.0, std::floor(length + 0.5)))), g(feed) {}
    double tick(double x) {
      const double d = static_cast<double>(buffer[i]), v = x - g * d;
      buffer[i] = static_cast<float>(v);
      if (++i >= buffer.size()) i = 0;
      return d + g * v;
    }
    void clear() { std::fill(buffer.begin(), buffer.end(), 0.0f); }
  private:
    std::vector<float> buffer;
    size_t i = 0;
    double g;
  };
  using Eight = std::array<double, LINES>;
  double rate;
  std::array<std::vector<float>, LINES> lines;
  int mask, w = 0;
  Eight lp{}, hp{}, v{}, length{};
  std::vector<Diffuser> diffuseL, diffuseR;
  double phase = 0;
  std::vector<float> echoL, echoR;
  int echoMask, ew = 0;
  double elpL = 0, elpR = 0, ehpL = 0, ehpR = 0, echoLength, wow = 0;
  std::vector<float> shim;
  int sw = 0, sp = 0;
  double shimLp = 0, shimHp = 0, size = 0.6;
  // Glided every sample: a cable or a dragged dial would click otherwise.
  double wet = 0, send = 0, shimmer = 0;
  double quiet = 1e12; // samples since anything was last heard going in or coming out
  // Worked out once a block.
  double scale = 1, fb = 0, damp = 0, echoTarget = 0, echoFeedback = 0;
  void startBlock(const RackSettings &s);
};

} // namespace chroma
