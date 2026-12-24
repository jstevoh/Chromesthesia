// Small fast noise from a seed, the same every time: Noise of src/rack/voices.ts, number for
// number, so that a check can give the web what the engine draws.
#pragma once
#include <cstdint>

namespace chroma {

class Noise {
public:
  explicit Noise(uint32_t seed) : s(seed * 2654435761u) { if (!s) s = 1; }
  /// -1 to 1.
  double next() { s ^= s << 13; s ^= s >> 17; s ^= s << 5; return s / 2147483648.0 - 1; }
private:
  uint32_t s;
};

} // namespace chroma
