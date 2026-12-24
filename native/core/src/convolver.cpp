#include "convolver.hpp"
#include "noise.hpp"
#include <algorithm>
#include <cmath>
#include <cstring>

namespace chroma {
namespace {

constexpr int SMALL = 128, LARGE = 2048, STEPS = LARGE / SMALL;
constexpr int LARGE_FROM = 2 * LARGE; // where in the impulse the large parts begin: one block to hear, one to work

const Fft &fftOf(int size) {
  static const Fft small(2 * SMALL), large(2 * LARGE);
  return size == small.size ? small : large;
}
// A spectrum of `block` is four runs of block + 1: the left's real and imaginary parts, the right's.
constexpr int bins(int block) { return block + 1; }
constexpr size_t stride(int block) { return 4 * static_cast<size_t>(bins(block)); }

/// Both sides in one transform: the left as the real part, the right as the imaginary one.
void spectrum(const Fft &fft, float *re, float *im, float *spare, float *out) {
  fft.run(re, im, spare);
  const int n = fft.size, half = n / 2, m = bins(half);
  for (int k = 0; k <= half; k++) {
    const int j = (n - k) & (n - 1);
    out[k] = 0.5f * (re[k] + re[j]);         out[m + k] = 0.5f * (im[k] - im[j]);
    out[2 * m + k] = 0.5f * (im[k] + im[j]); out[3 * m + k] = 0.5f * (re[j] - re[k]);
  }
}

std::vector<float> partsOf(const std::vector<float> sides[2], size_t from, size_t to, int block, int &parts) {
  const Fft &fft = fftOf(2 * block);
  parts = to > from ? static_cast<int>((to - from + static_cast<size_t>(block) - 1) / static_cast<size_t>(block)) : 0;
  const size_t n = static_cast<size_t>(fft.size);
  std::vector<float> out(static_cast<size_t>(parts) * stride(block)), re(n), im(n), spare(2 * n);
  for (int p = 0; p < parts; p++) {
    std::fill(re.begin(), re.end(), 0.0f); std::fill(im.begin(), im.end(), 0.0f);
    const size_t a = from + static_cast<size_t>(p) * static_cast<size_t>(block), b = std::min(to, a + static_cast<size_t>(block));
    // Divided by the size here, once, and not on the way back each time.
    for (size_t k = a; k < b; k++) { re[k - a] = sides[0][k] / static_cast<float>(n); im[k - a] = sides[1][k] / static_cast<float>(n); }
    spectrum(fft, re.data(), im.data(), spare.data(), &out[static_cast<size_t>(p) * stride(block)]);
  }
  return out;
}

} // namespace

Stereo roomImpulse(double rate, double seconds, double decay, double brightness, uint32_t seed) {
  const size_t length = static_cast<size_t>(rate * seconds);
  const double damping = 0.3 + (1 - brightness) * 0.6;
  Noise noise(seed);
  Stereo out{std::vector<float>(length), std::vector<float>(length)};
  for (std::vector<float> *side : {&out.left, &out.right}) {
    double before = 0;
    for (size_t i = 0; i < length; i++) {
      const double t = static_cast<double>(i) / static_cast<double>(length), white = noise.next();
      const double damped = i ? white * (1 - damping * t) + before * damping * t : white;
      before = (*side)[i] = static_cast<float>(damped * std::pow(1 - t, decay));
    }
  }
  return out;
}

Impulse::Impulse(const Stereo &sound, double rate, bool normalize) : length(std::min(sound.left.size(), sound.right.size())) {
  double scale = 1;
  if (normalize && length) {
    // ConvolverNode's: so that any impulse leaves the sound about as loud as it was.
    double power = 0;
    for (size_t k = 0; k < length; k++) power += static_cast<double>(sound.left[k]) * sound.left[k] + static_cast<double>(sound.right[k]) * sound.right[k];
    power = std::sqrt(power / (2 * static_cast<double>(length)));
    if (!std::isfinite(power) || power < 0.000125) power = 0.000125;
    scale = std::pow(10, -58 / 20.0) / power * 44100 / rate;
  }
  std::vector<float> sides[2]{sound.left, sound.right};
  for (int side = 0; side < 2; side++) {
    for (float &x : sides[side]) x = static_cast<float>(x * scale);
    head[side].assign(SMALL, 0);
    std::copy_n(sides[side].begin(), std::min<size_t>(length, SMALL), head[side].begin());
  }
  small = partsOf(sides, SMALL, std::min<size_t>(length, LARGE_FROM), SMALL, smalls);
  large = partsOf(sides, LARGE_FROM, length, LARGE, larges);
}

Convolver::Stage::Stage(int size, int count) : block(size), parts(count), fft(fftOf(2 * size)) {
  const size_t n = static_cast<size_t>(fft.size);
  for (auto &w : window) w.assign(n, 0);
  past.assign(static_cast<size_t>(parts) * stride(block), 0);
  sum.assign(stride(block), 0);
  re.assign(n, 0); im.assign(n, 0); spare.assign(2 * n, 0);
}

/// The window is full: keeps its spectrum and makes room for the next block.
void Convolver::Stage::push() {
  if (parts) {
    newest = (newest + parts - 1) % parts;
    std::copy(window[0].begin(), window[0].end(), re.begin());
    std::copy(window[1].begin(), window[1].end(), im.begin());
    spectrum(fft, re.data(), im.data(), spare.data(), &past[static_cast<size_t>(newest) * stride(block)]);
    std::fill(sum.begin(), sum.end(), 0.0f);
  }
  for (auto &w : window) std::copy(w.begin() + block, w.end(), w.begin());
}

void Convolver::Stage::multiply(const std::vector<float> &impulse, int from, int to) {
  const int m = bins(block);
  for (int p = from; p < to; p++) for (int side = 0; side < 2; side++) {
    const size_t skip = static_cast<size_t>(2 * side * m);
    const float *xr = &past[static_cast<size_t>((newest + p) % parts) * stride(block) + skip], *xi = xr + m;
    const float *hr = &impulse[static_cast<size_t>(p) * stride(block) + skip], *hi = hr + m;
    float *__restrict yr = &sum[skip], *__restrict yi = yr + m;
    for (int k = 0; k < m; k++) { yr[k] += xr[k] * hr[k] - xi[k] * hi[k]; yi[k] += xr[k] * hi[k] + xi[k] * hr[k]; }
  }
}

/// The sum as sound: the block that follows the window.
void Convolver::Stage::finish(std::vector<float> out[2]) {
  if (!parts) return;
  const int n = fft.size, m = bins(block);
  const float *lr = sum.data(), *li = lr + m, *rr = li + m, *ri = rr + m;
  for (int k = 0; k < m; k++) {
    const int j = (n - k) & (n - 1);
    re[static_cast<size_t>(j)] = lr[k] + ri[k]; im[static_cast<size_t>(j)] = rr[k] - li[k];
    re[static_cast<size_t>(k)] = lr[k] - ri[k]; im[static_cast<size_t>(k)] = rr[k] + li[k];
  }
  fft.run(im.data(), re.data(), spare.data());
  std::copy(re.begin() + block, re.end(), out[0].begin());
  std::copy(im.begin() + block, im.end(), out[1].begin());
}

Convolver::Convolver(std::shared_ptr<const Impulse> i) : impulse(std::move(i)), small(SMALL, impulse->smalls), large(LARGE, impulse->larges) {
  for (int side = 0; side < 2; side++) { soon[side].assign(SMALL, 0); later[side].assign(LARGE, 0); playing[side].assign(LARGE, 0); }
  quiet = rest = static_cast<int64_t>(impulse->length) + 4 * LARGE;
}

void Convolver::blockDone() {
  at = 0;
  const int now = step;
  step = (step + 1) % STEPS;
  if (quiet >= rest) return; // everything held is zero
  for (int side = 0; side < 2; side++) std::copy_n(small.window[side].begin() + SMALL, SMALL, large.window[side].begin() + LARGE + now * SMALL);
  small.push();
  small.multiply(impulse->small, 0, small.parts);
  small.finish(soon);
  if (now == STEPS - 1) {
    for (int side = 0; side < 2; side++) std::swap(playing[side], later[side]);
    large.push();
  } else if (now < STEPS - 2) large.multiply(impulse->large, large.parts * now / (STEPS - 2), large.parts * (now + 1) / (STEPS - 2));
  else large.finish(later);
}

void Convolver::render(const float *inLeft, const float *inRight, float *left, float *right, int n) {
  while (n > 0) {
    const int m = std::min(n, SMALL - at);
    for (int k = 0; k < m; k++) quiet = inLeft[k] != 0 || inRight[k] != 0 ? 0 : quiet + 1;
    const float *in[2] = {inLeft, inRight};
    float *out[2] = {left, right};
    for (int side = 0; side < 2; side++) std::memcpy(&small.window[side][static_cast<size_t>(SMALL + at)], in[side], static_cast<size_t>(m) * sizeof(float));
    for (int side = 0; side < 2; side++) {
      float *__restrict y = out[side];
      if (quiet >= rest) { std::fill(y, y + m, 0.0f); continue; }
      const float *a = &soon[side][static_cast<size_t>(at)], *b = &playing[side][static_cast<size_t>(step * SMALL + at)], *h = impulse->head[side].data();
      for (int k = 0; k < m; k++) y[k] = a[k] + b[k];
      const float *x = &small.window[side][static_cast<size_t>(SMALL + at)];
      for (int j = 0; j < SMALL; j++) for (int k = 0; k < m; k++) y[k] += h[j] * x[k - j];
    }
    at += m; inLeft += m; inRight += m; left += m; right += m; n -= m;
    if (at == SMALL) blockDone();
  }
}

} // namespace chroma
