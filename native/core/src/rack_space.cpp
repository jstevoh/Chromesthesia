#include "rack_space.hpp"
#include "rack_voice.hpp"

namespace chroma {
namespace {
constexpr double LENGTHS[] = {1433, 1601, 1867, 2053, 2251, 2399, 2617, 2797}; // samples at 48 kHz, at half size
constexpr double DIFFUSE[] = {142, 107, 379, 277};
int powerOver(double n) { int m = 1; while (m < n) m *= 2; return m; }
double between(const std::vector<float> &line, double at, int mask) {
  const double whole = std::floor(at), f = at - whole;
  const int i = static_cast<int>(whole);
  return static_cast<double>(line[static_cast<size_t>(i & mask)]) * (1 - f) + static_cast<double>(line[static_cast<size_t>((i + 1) & mask)]) * f;
}
} // namespace

RackSpace::RackSpace(double r) : rate(r), echoLength(r * 0.38) {
  const double k = rate / 48000;
  const int n = powerOver(2797 * 2.6 * k + 64), m = powerOver(rate * 2);
  for (auto &line : lines) line.resize(static_cast<size_t>(n));
  mask = n - 1;
  for (int d = 0; d < 4; d++) {
    diffuseL.emplace_back(DIFFUSE[d] * k, d < 2 ? 0.72 : 0.6);
    diffuseR.emplace_back((DIFFUSE[d] + 17) * k, d < 2 ? 0.72 : 0.6);
  }
  echoL.resize(static_cast<size_t>(m)); echoR.resize(static_cast<size_t>(m));
  echoMask = m - 1;
  shim.resize(SHIMMER);
}

void RackSpace::clear() {
  const auto empty = [](std::vector<float> &x) { std::fill(x.begin(), x.end(), 0.0f); };
  for (auto &line : lines) empty(line);
  for (auto *side : {&diffuseL, &diffuseR}) for (Diffuser &d : *side) d.clear();
  empty(echoL); empty(echoR); empty(shim);
  lp.fill(0); hp.fill(0);
  elpL = elpR = ehpL = ehpR = shimLp = shimHp = 0;
  quiet = 1e12;
}

void RackSpace::startBlock(const RackSettings &s) {
  size += (s.size - size) * std::min(1.0, BLOCK / (rate * 0.4));
  scale = (0.7 + 1.8 * size) * rate / 48000;
  fb = std::pow(10, -3 * 2127 * scale / ((0.8 + 9 * size * size) * rate));
  damp = 1 - std::exp(-TAU * (2600 + 5200 * s.tone) / rate);
  echoTarget = std::clamp(s.echoTime, 0.03, 1.9) * rate;
  echoFeedback = std::min(0.92, s.echoFeedback);
}

void RackSpace::process(float *left, float *right, Sample from, int n, const RackSettings &s) {
  const double k = rate / 48000, low = 1 - std::exp(-TAU * 90 / rate);
  if (from % BLOCK == 0 && !asleep()) startBlock(s);
  const double echoDamp = 1 - std::exp(-TAU * 3200 / rate), echoLow = 1 - std::exp(-TAU * 160 / rate), glide = 1 - std::exp(-1 / (0.02 * rate));

  for (int i = 0; i < n; i++) {
    double l = static_cast<double>(left[i]), r = static_cast<double>(right[i]);
    bool woke = false;
    const bool in = std::fabs(l) + std::fabs(r) > 1e-6;
    if (asleep()) {
      if (!in) continue;
      woke = true;
      startBlock(s);
      wet = s.space; send = s.echo; shimmer = s.shimmer;
      // The web wakes with the block, so what moves has moved since then.
      const int late = static_cast<int>((from + i) % BLOCK);
      wow += TAU * 0.37 / rate * late; phase += TAU * 0.11 / rate * late;
      echoLength = echoTarget + (echoLength - echoTarget) * std::pow(1 - 0.00006, late);
      if (shimmer > 1e-5) sp = (sp + late) % (SHIMMER / 2);
    }
    wet += (s.space - wet) * glide;
    send += (s.echo - send) * glide;
    shimmer += (s.shimmer - shimmer) * glide;

    // Echo
    echoLength += (echoTarget - echoLength) * 0.00006;
    wow += TAU * 0.37 / rate; if (wow > TAU) wow -= TAU;
    const double back = ew - (echoLength + std::sin(wow) * 9 * k + std::sin(wow * 5) * 1.3 * k);
    elpL += (between(echoL, back, echoMask) - elpL) * echoDamp; ehpL += (elpL - ehpL) * echoLow;
    elpR += (between(echoR, back, echoMask) - elpR) * echoDamp; ehpR += (elpR - ehpR) * echoLow;
    const double tl = elpL - ehpL, tr = elpR - ehpR;
    echoL[static_cast<size_t>(ew)] = static_cast<float>(soft((0.7 * l + 0.3 * r) * send + tr * echoFeedback));
    echoR[static_cast<size_t>(ew)] = static_cast<float>(soft(tl * echoFeedback));
    ew = (ew + 1) & echoMask;
    l += tl; r += tr;

    // Reverb
    double a = l, b = r;
    for (size_t d = 0; d < 4; d++) { a = diffuseL[d].tick(a); b = diffuseR[d].tick(b); }
    phase += TAU * 0.11 / rate; if (phase > TAU * 100) phase -= TAU * 100;
    const bool retune = ((from + i) & 7) == 0 || woke;
    double sum = 0;
    for (size_t q = 0; q < LINES; q++) {
      if (retune) length[q] = LENGTHS[q] * scale + (q & 1 ? 11 * k * std::sin(phase * (1 + static_cast<double>(q) * 0.13) + static_cast<double>(q) * 1.7) : 0);
      lp[q] += (between(lines[q], w - length[q], mask) - lp[q]) * damp; hp[q] += (lp[q] - hp[q]) * low;
      v[q] = lp[q] - hp[q] * 0.6;
      sum += v[q];
    }
    const double outL = v[0] - v[2] + v[4] - v[6] + 0.6 * (v[1] - v[5]), outR = v[1] - v[3] + v[5] - v[7] + 0.6 * (v[4] - v[0]);

    double up = 0;
    if (shimmer > 1e-5) {
      // Two read heads crossfading at twice the speed: an octave up.
      constexpr int W = SHIMMER / 2, M = SHIMMER - 1;
      shimHp += (shimLp - shimHp) * low * 3;
      shimLp += ((outL + outR) * 0.35 - shimLp) * 0.35;
      shim[static_cast<size_t>(sw)] = static_cast<float>(shimLp - shimHp);
      sp = (sp + 1) % W;
      const double turn = std::sin(TAU / 2 * sp / W), w1 = turn * turn;
      const auto head = [&](int behind) { return static_cast<double>(shim[static_cast<size_t>((sw - behind) & M)]); };
      up = (head(W - sp) * w1 + head(W - (sp + W / 2) % W) * (1 - w1)) * shimmer * 0.55;
      sw = (sw + 1) & M;
    }
    const double spread = sum * 0.25; // Householder: every line feeds every other, losing nothing
    for (size_t q = 0; q < LINES; q++) lines[q][static_cast<size_t>(w)] = static_cast<float>((q & 1 ? b : a) * 0.35 + up * (q < 4 ? 1 : -1) + (v[q] - spread) * fb);
    w = (w + 1) & mask;

    const double dry = 1 - 0.35 * wet;
    left[i] = static_cast<float>(l * dry + outL * wet * 0.9);
    right[i] = static_cast<float>(r * dry + outR * wet * 0.9);
    if (in || std::fabs(l) + std::fabs(r) + std::fabs(outL) + std::fabs(outR) > 1e-5) quiet = 0; else quiet++;
  }
}

} // namespace chroma
