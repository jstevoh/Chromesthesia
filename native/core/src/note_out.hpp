// The scanner's voices as MIDI notes: src/midi/noteOut.ts. A gate that opens is a
// note-on with the picture's level as its velocity, one that closes a note-off, and a pitch that
// moves to another semitone meanwhile a new note. With the Rack a strike is the note, at the
// strike's own time and pitch.
//
// The audio thread works the notes out and leaves them in a queue, each with the time it is heard
// at. One other thread takes them from there to a cable, a host or another app.
#pragma once
#include "chroma_core.h"
#include "pitch.hpp"
#include <algorithm>
#include <array>
#include <atomic>
#include <cmath>
#include <optional>

namespace chroma {

class NoteOut {
public:
  // ---------- The control thread ----------
  /// `mode` is a ChromaMidiMode. Every call lets go of the notes that sound, also one that changes nothing.
  void set(int mode, int channel) {
    const uint32_t count = (asked.load(std::memory_order_relaxed) >> 8) + 1;
    asked.store(count << 8 | static_cast<uint32_t>(std::clamp(channel, 0, 15)) << 4 | static_cast<uint32_t>(std::clamp(mode, 0, 2)), std::memory_order_release);
  }

  // ---------- The thread that sends them ----------
  int take(ChromaMidi *to, int most) {
    const uint32_t from = read.load(std::memory_order_relaxed), waiting = written.load(std::memory_order_acquire) - from;
    const uint32_t n = std::min(waiting, static_cast<uint32_t>(std::max(0, most)));
    for (uint32_t k = 0; k < n; k++) to[k] = queue[(from + k) % ROOM];
    read.store(from + n, std::memory_order_release);
    return static_cast<int>(n);
  }

  // ---------- The audio thread. Times are in milliseconds ----------
  /// What was asked for since the last call.
  void refresh(double at) {
    const uint32_t now = asked.load(std::memory_order_acquire);
    if (now == heard) return;
    heard = now;
    allOff(at);
    mode = static_cast<int>(now & 15);
    channel = static_cast<int>(now >> 4 & 15);
  }
  /// Voice `i` as a scan leaves it. `strike` says whether a note begins, for a voice that decides that itself.
  void voice(int i, double at, bool on, double hz, double level, std::optional<bool> strike) {
    if (mode == CHROMA_MIDI_OFF || (mode == CHROMA_MIDI_EACH && i >= CHANNELS)) return; // two points on a channel would bend each other
    const double midi = hz > 0 ? 69 + 12 * std::log2(hz / 440) : NAN;
    Voice &v = voices[static_cast<size_t>(i)];
    if (!on || !(midi > -0.5 && midi < 127.5)) { end(v, at); return; }
    if (strike && *strike) { end(v, at); start(i, midi, level, at); return; }
    if (!v.sounds) { if (!strike) start(i, midi, level, at); return; }
    if (std::fabs(midi - v.note) > MOVED) {
      if (strike || at - v.since < SHORTEST) return;
      end(v, at);
      start(i, midi, level, at);
    } else if (mode == CHROMA_MIDI_EACH && std::fabs(midi - v.note - v.bend) >= BEND_STEP && at - v.bent >= BEND_GAP && hasRoom()) {
      v.bend = midi - v.note; v.bent = at;
      bend(v, at);
    }
  }
  /// A message that is no note: the clock's.
  void say(int status, int a, int b, double at) {
    if (!hasRoom()) return;
    put(status, a, b, at);
  }
  /// Lets go of everything, after whatever is already on its way.
  void allOff(double at) {
    at = std::max(at, last);
    for (Voice &v : voices) end(v, at);
  }

private:
  static constexpr int CHANNELS = 16;      // MIDI has no more
  static constexpr double MOVED = 0.6;     // semitones from the note before it changes: past half, so it can't flicker
  static constexpr double SHORTEST = 50;   // ms: a voice sliding over the picture changes note at most this often
  static constexpr double BEND_RANGE = 2;  // semitones: what a synth bends by unless told otherwise
  static constexpr double BEND_STEP = 0.05; // semitones, and
  static constexpr double BEND_GAP = 20;   // ms: smaller or sooner bends aren't sent, so sixteen fit down a MIDI cable
  static constexpr uint32_t ROOM = 1024, KEPT = 2 * MAX_VOICES; // KEPT for the note-offs, which are never left out

  struct Voice { bool sounds = false; int note = 0, channel = 0; double since = 0, bend = 0, bent = 0; };
  std::array<Voice, MAX_VOICES> voices{};
  std::array<int, 16 * 128> holding{};  // voices on each channel's note
  std::array<double, 16 * 128> freed{}; // when each was last let go of
  double last = 0; // the latest time sent for: an off must not overtake it
  int mode = CHROMA_MIDI_OFF, channel = 0;
  uint32_t heard = 0;
  std::atomic<uint32_t> asked{0};
  std::array<ChromaMidi, ROOM> queue{};
  std::atomic<uint32_t> written{0}, read{0};

  static size_t key(int ch, int note) { return static_cast<size_t>(ch * 128 + note); }
  /// Nobody takes the notes any more once it is false: no new ones begin.
  bool hasRoom() const { return written.load(std::memory_order_relaxed) - read.load(std::memory_order_acquire) < ROOM - KEPT; }
  void emit(int status, int a, int b, double at) {
    last = std::max(last, at);
    put(status, a, b, at);
  }
  void put(int status, int a, int b, double at) {
    const uint32_t k = written.load(std::memory_order_relaxed);
    queue[k % ROOM] = {at / 1000, {static_cast<uint8_t>(status), static_cast<uint8_t>(a), static_cast<uint8_t>(b)}};
    written.store(k + 1, std::memory_order_release);
  }
  void bend(const Voice &v, double at) {
    const int x = static_cast<int>(std::clamp(std::floor(8192 + v.bend / BEND_RANGE * 8192 + 0.5), 0.0, 16383.0));
    emit(0xe0 | v.channel, x & 127, x >> 7, at);
  }
  void start(int i, double midi, double level, double at) {
    if (!hasRoom()) return;
    Voice &v = voices[static_cast<size_t>(i)];
    v.sounds = true;
    v.note = std::min(127, static_cast<int>(std::floor(midi + 0.5)));
    v.channel = mode == CHROMA_MIDI_EACH ? i : channel;
    const size_t k = key(v.channel, v.note);
    v.since = v.bent = std::max(at, freed[k]);
    v.bend = 0;
    if (mode == CHROMA_MIDI_EACH) { v.bend = midi - v.note; bend(v, v.since); }
    // Two points on one note of one channel are one key held down: played once, let go once.
    if (holding[k]++ == 0) emit(0x90 | v.channel, v.note, static_cast<int>(std::clamp(std::floor(level * 127 + 0.5), 1.0, 127.0)), v.since);
  }
  void end(Voice &v, double at) {
    if (!v.sounds) return;
    v.sounds = false;
    at = std::max(at, v.since); // a strummed note may not have begun yet
    const size_t k = key(v.channel, v.note);
    if (--holding[k] > 0) return;
    freed[k] = at;
    emit(0x80 | v.channel, v.note, 0, at);
  }
};

} // namespace chroma
