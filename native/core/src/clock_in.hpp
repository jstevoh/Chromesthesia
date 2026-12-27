// Another's tempo and place, from its MIDI clock: 24 pulses a quarter note, Start, Continue, Stop
// and Song Position. The web has nothing like it.
//
// Pulses come a millisecond early or late, so the tempo is a straight line through the last
// second of them. The thread that hears them works the line out and leaves it for the audio thread, which
// asks where the song is when its next samples are heard, a little after the newest pulse.
#pragma once
#include <algorithm>
#include <array>
#include <atomic>
#include <cmath>
#include <cstdint>

namespace chroma {

class ClockIn {
public:
  static constexpr int PULSES = 24; // a quarter note

  // ---------- The thread that hears the clock ----------
  /// One message of the clock's, and the second it is for. Anything else is left alone.
  void hear(uint8_t status, uint8_t a, uint8_t b, double at) {
    switch (status) {
      case 0xf8: pulse(at); return;
      case 0xfa: place = 0; isWaiting = true; return;
      case 0xfb: isWaiting = true; return;
      case 0xfc:
        if (line.moves) place = next; // Continue goes on from there
        isWaiting = line.moves = false;
        break;
      case 0xf2: // in sixteenths
        place = (a | b << 7) * (PULSES / 4);
        if (line.moves) isWaiting = true;
        return;
      default: return;
    }
    tell();
  }
  /// Nobody is followed any more, or somebody else.
  void forget() {
    line = {}; count = 0; place = next = 0; isWaiting = false;
    tell();
  }

  // ---------- Any thread ----------
  /// Quarter notes a minute, 0 while it isn't known.
  double tempo() const { return told[0].load(std::memory_order_relaxed); }

  // ---------- The audio thread ----------
  struct Song { double tempo = 0, beat = NAN; bool moves = false; };
  /// Where the song is at that second, in quarter notes; NAN while nobody has said so. Goes there without
  /// a jump, but for a start. Asked again after a while, or late, it is where the song is by now.
  Song at(double second) {
    if (const Line l = ask(); l.edition != heard.edition) {
      if (l.moves && l.starts != heard.starts) { // from the first beat, also when that is heard a little late
        const double late = second - l.at + (l.beat - l.from) * 60 / l.tempo;
        now = {l.tempo, l.from + (late < LATE ? 0 : late * l.tempo / 60), true};
        when = second;
      }
      heard = l;
    }
    if (!(heard.tempo > 0)) return now = {};
    if (!heard.moves) return now = {heard.tempo, NAN, false};
    const double here = now.beat + (second - when) * now.tempo / 60, there = heard.beat + (second - heard.at) * heard.tempo / 60;
    const double behind = (there - here) * 60 / heard.tempo; // s
    now.beat = std::fabs(behind) > LOST ? there : here;
    now.tempo = heard.tempo * (1 + std::clamp(behind / CATCH_UP, -HURRY, HURRY));
    now.moves = true;
    when = second;
    return now;
  }

private:
  static constexpr int KEPT = 24, FEWEST = 4;
  static constexpr double SILENCE = 0.5;   // s without a pulse, after which the ones before say nothing of the tempo
  static constexpr double OFF = 0.004;     // s: three pulses in a row this far to one side are another tempo
  static constexpr double CATCH_UP = 0.05, HURRY = 0.1, LOST = 0.5; // s, a share of the tempo, s
  static constexpr double LATE = 0.15;     // s after its start a song is joined where it is, not at its first beat

  struct Line { double tempo = 0, beat = 0, at = 0, from = 0; bool moves = false; uint32_t starts = 0, edition = 0; };

  // The hearing thread's.
  Line line;
  std::array<double, KEPT> times{}; // of the last pulses, the newest at count - 1
  int count = 0, odd = 0;           // odd: pulses in a row that came early (less than 0) or late
  int64_t place = 0, next = 0;      // the pulse a start begins at, and the one that comes next
  bool isWaiting = false;           // for the first pulse after Start

  // The audio thread's.
  Line heard;
  Song now;
  double when = 0;

  // Between them: the line, whole or not at all.
  std::atomic<uint32_t> edition{0};
  std::atomic<double> told[4]{};
  std::atomic<uint32_t> state{0}; // starts, and whether it moves

  void pulse(double at) {
    if (count && !(at > times[static_cast<size_t>(count - 1)])) return; // the same one twice
    if (count && at - times[static_cast<size_t>(count - 1)] > SILENCE) count = odd = 0;
    if (count >= FEWEST) {
      const double late = at - (begin + step * count);
      odd = std::fabs(late) < OFF ? 0 : late > 0 ? std::max(odd, 0) + 1 : std::min(odd, 0) - 1;
      if (std::abs(odd) >= 3) { std::copy(times.begin() + count - 3, times.begin() + count, times.begin()); count = 3; odd = 0; }
    }
    if (count == KEPT) { std::copy(times.begin() + 1, times.end(), times.begin()); count--; }
    times[static_cast<size_t>(count++)] = at;
    if (isWaiting) {
      isWaiting = false;
      next = place;
      line.from = static_cast<double>(place) / PULSES;
      line.moves = true;
      line.starts++;
    }
    if (count >= FEWEST) fit();
    line.beat = static_cast<double>(next++) / PULSES;
    line.at = count >= FEWEST ? begin + step * (count - 1) : at;
    if (line.tempo > 0) tell();
  }

  double begin = 0, step = 0; // the line through `times`
  void fit() {
    const double n = count, middle = (n - 1) / 2;
    double mean = 0, slope = 0;
    for (int k = 0; k < count; k++) mean += (times[static_cast<size_t>(k)] - times[0]) / n;
    for (int k = 0; k < count; k++) slope += (k - middle) * (times[static_cast<size_t>(k)] - times[0] - mean);
    step = slope / (n * (n * n - 1) / 12);
    begin = times[0] + mean - step * middle;
    line.tempo = 60 / (step * PULSES);
  }

  void tell() {
    const uint32_t e = edition.load(std::memory_order_relaxed);
    edition.store(e + 1, std::memory_order_relaxed);
    std::atomic_thread_fence(std::memory_order_release);
    const double all[4] = {line.tempo, line.beat, line.at, line.from};
    for (int k = 0; k < 4; k++) told[k].store(all[k], std::memory_order_relaxed);
    state.store(line.starts << 1 | (line.moves ? 1u : 0u), std::memory_order_relaxed);
    edition.store(e + 2, std::memory_order_release);
  }
  /// The audio thread's.
  Line ask() const {
    for (int tries = 0; tries < 8; tries++) {
      const uint32_t e = edition.load(std::memory_order_acquire);
      if (e & 1) continue;
      Line l{told[0].load(std::memory_order_relaxed), told[1].load(std::memory_order_relaxed), told[2].load(std::memory_order_relaxed), told[3].load(std::memory_order_relaxed), false, 0, e};
      const uint32_t s = state.load(std::memory_order_relaxed);
      l.moves = s & 1; l.starts = s >> 1;
      std::atomic_thread_fence(std::memory_order_acquire);
      if (edition.load(std::memory_order_relaxed) == e) return l;
    }
    return heard; // it is being written this very moment: the one before
  }
};

} // namespace chroma
