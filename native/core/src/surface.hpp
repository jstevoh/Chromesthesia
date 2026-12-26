// What the picture is like around a point: its edges, its texture and the size of the area the
// point is in (PLAN 14l). The app's own; the website has none of these. Worked out on the audio
// thread, for the points that a voice plays by them alone: no memory, and at most some 1,500 pixels a point.
#pragma once
#include <cstdint>

namespace chroma {

/// All 0 to 1.
struct Surface {
  double edges = 0;   ///< the sharpest step in brightness near by (Sobel), less the further off it is
  double texture = 0; ///< how rough it is: grain, leaves, cloth. One clean edge is hardly any
  double size = 1;    ///< how far the colour under the point goes on: 1 is the whole picture
};
/// The picture is RGBA, rows from the top; `x` and `y` are a pixel in it.
Surface surfaceAt(const uint8_t *rgba, int w, int h, int x, int y);

} // namespace chroma
