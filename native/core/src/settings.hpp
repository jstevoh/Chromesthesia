// The parameters by number, and a copy of them all that one scan plays by.
#pragma once
#include "chroma_core.h"
#include <atomic>

namespace chroma {

#define CHROMA_ONE(id, NAME, key, count, min, max, usual) +1
constexpr int PARAMS = 0 CHROMA_PARAMS(CHROMA_ONE);
#undef CHROMA_ONE

extern const ChromaParamInfo INFO[PARAMS]; // at its own id: the ids run from 0 with no gaps
extern const int FIRST[PARAMS + 1];        // where each one's values start
#define CHROMA_COUNT(id, NAME, key, count, min, max, usual) +count
constexpr int VALUES = 0 CHROMA_PARAMS(CHROMA_COUNT);
#undef CHROMA_COUNT

/// What makes the scanner's sound, in the order of params.cpp's SOUND_MODES.
enum class SoundMode { points, landscape, score, colour };

struct Settings {
  double values[VALUES]; // doubles, as on the web: a float 0.8 can put a point on the next pixel
  double get(int id, int index = 0) const { return values[FIRST[id] + index]; }
  bool on(int id, int index = 0) const { return get(id, index) >= 0.5; }
  template <class T = int> T choice(int id, int index = 0) const { return static_cast<T>(static_cast<int>(get(id, index) + 0.5)); }
  SoundMode mode() const { return choice<SoundMode>(CHROMA_SOUND_MODE); }
};

} // namespace chroma
