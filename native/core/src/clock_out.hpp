// The engine's own tempo and place as a MIDI clock for others: 24 pulses a quarter note, Start at
// the first beat, Song Position and Continue anywhere else, Stop. All on the audio thread.
#pragma once
#include "host.hpp"
#include "note_out.hpp"
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdlib>

namespace chroma {

class ClockOut {
public:
  /// The pulses that fall in the `frames` samples from `now` on. `song` leads the steps, and `heardAt` has the
  /// milliseconds a sample is heard at. `runs` is false when it isn't to be sent, or nothing plays.
  template <class HeardAt> void send(NoteOut &to, bool runs, const Host &song, Sample now, int frames, double rate, HeardAt heardAt) {
    const double here = heardAt(static_cast<double>(now));
    if (!runs) { stop(to, here); return; }
    const double from = song.beatAt(now, rate) * PULSES, until = song.beatAt(now + frames, rate) * PULSES;
    const int64_t first = std::max<int64_t>(0, static_cast<int64_t>(std::ceil(from - 1e-6))); // none before the first beat
    if (isRunning && std::llabs(first - reached) > 1) stop(to, here); // the song has jumped
    if (!isRunning) {
      isRunning = true;
      if (!first) { next = 0; to.say(0xfa, 0, 0, here); }
      else { // a place is told in sixteenths
        const int64_t place = (first + SIXTEENTH - 1) / SIXTEENTH;
        next = place * SIXTEENTH;
        to.say(0xf2, static_cast<int>(place & 127), static_cast<int>(place >> 7 & 127), here);
        to.say(0xfb, 0, 0, here);
      }
    }
    reached = std::max<int64_t>(0, static_cast<int64_t>(std::ceil(until - 1e-6)));
    for (; static_cast<double>(next) < until - 1e-6; next++) to.say(0xf8, 0, 0, std::max(here, heardAt(song.sampleOf(static_cast<double>(next) / PULSES, rate))));
  }
  /// Whoever listens may be another: it is told of the place from the start.
  void again(NoteOut &to, double at) { stop(to, at); }

private:
  static constexpr int PULSES = 24, SIXTEENTH = PULSES / 4;
  bool isRunning = false;
  int64_t next = 0, reached = 0; // the pulse sent next, and the song's first one after the samples before
  void stop(NoteOut &to, double at) {
    if (isRunning) to.say(0xfc, 0, 0, at);
    isRunning = false;
  }
};

} // namespace chroma
