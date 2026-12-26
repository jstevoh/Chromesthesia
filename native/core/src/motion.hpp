// What moves in a video or the camera, and which way (PLAN 14k). The app's own; the website has
// none. `MotionSense` compares each frame with one from a moment before, on the thread that brings
// the frames; `MotionGate`, on the audio thread, makes notes of what moves under a point.
#pragma once
#include <cstdint>
#include <deque>
#include <vector>

namespace chroma {

/// 64 × 36 places over the picture, row by row from the top.
struct Motion {
  static constexpr int W = 64, H = 36, PLACES = W * H;
  std::vector<float> amount; ///< how much each changed, 0 to 1; empty for a picture that stands still
  std::vector<float> across, down; ///< which way it went, in pictures a second

  struct At { double amount = 0, across = 0, down = 0; };
  At at(double x, double y) const; ///< under a point, 0 to 1 each way
  /// Keeps the most of both, when nobody has looked at the frame before. Takes no memory; `earlier` is spent.
  void add(Motion &earlier);
};

class MotionSense {
public:
  /// A still picture: nothing moves, and the next frame is the first.
  void forget() { before.clear(); }
  /// The next frame, `seconds` into the video or by any clock. A cut to another scene is no motion.
  Motion see(const uint8_t *rgba, int w, int h, double seconds);

private:
  struct Small { double at; std::vector<float> colour, light; }; // of each place: red, green and blue, and how bright, 0 to 1
  std::deque<Small> before;
};

/// A point's notes: one as something comes by, and more while it goes on, the sooner the more it moves.
class MotionGate {
public:
  struct Heard { bool strikes = false, on = false; double strength = 0, across = 0, down = 0; };
  /// One scan at `at`, in seconds. `needed` is the least motion that plays, `hold` how long a note lasts at least.
  Heard hear(double at, const Motion::At &m, double needed, double hold);
  void forget() { *this = {}; }
  double hz = 0; ///< of the last note
private:
  bool moving = false;
  double struck = -1e9, until = -1e9, strength = 0, across = 0, down = 0;
};

} // namespace chroma
