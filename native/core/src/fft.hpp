// A Fourier transform of a power of two, for the convolver. Stockham's method: it needs no
// reordering, and its inner loop is one a compiler turns into vector code.
#pragma once
#include <cmath>
#include <utility>
#include <vector>

namespace chroma {

class Fft {
public:
  explicit Fft(int n) : size(n), c(static_cast<size_t>(n) / 2), s(static_cast<size_t>(n) / 2) {
    for (size_t k = 0; k < c.size(); k++) {
      const double a = -2 * 3.141592653589793 * static_cast<double>(k) / n;
      c[k] = static_cast<float>(std::cos(a)); s[k] = static_cast<float>(std::sin(a));
    }
  }
  const int size;
  /// In place; `spare` is `2 * size` floats to work in. For the way back, not divided by the
  /// size, give `im` for `re` and `re` for `im`.
  void run(float *re, float *im, float *spare) const {
    float *xr = re, *xi = im, *yr = spare, *yi = spare + size;
    for (int half = size / 2, run = 1; half >= 1; half /= 2, run *= 2) {
      for (int p = 0; p < half; p++) {
        const float wr = c[static_cast<size_t>(p * run)], wi = s[static_cast<size_t>(p * run)];
        const float *ar = xr + p * run, *ai = xi + p * run, *br = ar + half * run, *bi = ai + half * run;
        float *__restrict ur = yr + 2 * p * run, *__restrict ui = yi + 2 * p * run, *__restrict vr = ur + run, *__restrict vi = ui + run;
        for (int q = 0; q < run; q++) {
          const float dr = ar[q] - br[q], di = ai[q] - bi[q];
          ur[q] = ar[q] + br[q]; ui[q] = ai[q] + bi[q];
          vr[q] = dr * wr - di * wi; vi[q] = dr * wi + di * wr;
        }
      }
      std::swap(xr, yr); std::swap(xi, yi);
    }
    if (xr != re) for (int k = 0; k < size; k++) { re[k] = xr[k]; im[k] = xi[k]; }
  }
private:
  std::vector<float> c, s;
};

} // namespace chroma
