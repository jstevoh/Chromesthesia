// How the checks of the native engine compare two sounds: by their spectra, because a browser
// rounds a gliding pitch to a float and its waves drift from the true ones.

export const db = (x) => 20 * Math.log10(Math.max(x, 1e-10));
export const rms = (x) => { let s = 0; for (const v of x) s += v * v; return Math.sqrt(s / x.length); };
/**
 * A sound with each side's constant part taken away. The web's saturation curve has its middle half
 * a step off zero (makeDistortionCurve), so its master bus adds a constant -78 dB to all that
 * plays: nothing is heard of it, but it is more than -40 dB under a quiet patch. The engine
 * has none. Compare what has been through both buses with this on both.
 */
export const withoutOffset = (x) => { const mean = [0, 0]; x.forEach((v, i) => { mean[i % 2] += v / (x.length / 2); }); return x.map((v, i) => v - mean[i % 2]); };
/** The spectrum of each 43 ms, both sides one after the other. */
export function spectra(x) {
  const N = 2048, out = [], re = new Float64Array(N), im = new Float64Array(N);
  for (const side of [0, 1]) for (let at = 0; at + N <= x.length / 2; at += N / 2) {
    for (let i = 0; i < N; i++) { let j = 0; for (let b = 1, r = N >> 1; b < N; b <<= 1, r >>= 1) if (i & b) j |= r; re[j] = x[2 * (at + i) + side] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)); im[j] = 0; }
    for (let len = 2; len <= N; len <<= 1) for (let k = 0; k < len / 2; k++) {
      const c = Math.cos(2 * Math.PI * k / len), s = -Math.sin(2 * Math.PI * k / len);
      for (let i = k; i < N; i += len) { const j = i + len / 2, r = re[j] * c - im[j] * s, m = re[j] * s + im[j] * c; re[j] = re[i] - r; im[j] = im[i] - m; re[i] += r; im[i] += m; }
    }
    for (let k = 0; k <= N / 2; k++) out.push(Math.hypot(re[k], im[k]));
  }
  return out;
}
/** How far under `b` the difference of the two spectra is, in dB: -40 is a hundredth. Both are left and right in turn. */
export const apart = (a, b) => { const A = spectra(a), B = spectra(b); let d = 0, s = 0; for (let i = 0; i < B.length; i++) { d += (A[i] - B[i]) ** 2; s += B[i] ** 2; } return 10 * Math.log10(d / s + 1e-20); };
