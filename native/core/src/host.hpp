// The engine as an instrument in a host such as Logic or GarageBand: when it sounds, the key a
// keyboard gives it, and the song's tempo and place. All on the audio thread but `ask`.
//
// Nothing here writes to the engine's settings: a key and a tempo lie over them while they last, so
// a song keeps the sound as its maker left it. How keys pick a root, a scale and a register is
// the web's rule (src/midi/keys.ts).
#pragma once
#include "chroma_core.h"
#include "dsp.hpp"
#include "pitch.hpp"
#include "settings.hpp"
#include <algorithm>
#include <atomic>
#include <bitset>
#include <cmath>
#include <utility>

namespace chroma {

class Host {
public:
  // ---------- Any thread ----------
  void ask(int plays, bool keysPick, bool followsTempo) {
    asked.store(16 | (plays & 3) | (keysPick ? 4 : 0) | (followsTempo ? 8 : 0), std::memory_order_relaxed);
  }
  /// There is none any more.
  void leave() { asked.store(0, std::memory_order_relaxed); }
  /// Whether there is a host at all: without one, the engine is as it is in the app.
  bool there() const { return asked.load(std::memory_order_relaxed) != 0; }

  // ---------- The audio thread ----------
  /// One message from a keyboard, heard from the next sample on.
  void midi(uint8_t status, uint8_t a, uint8_t b, const Settings &settings) {
    const int kind = status & 0xf0;
    if (a > 127) return;
    if (kind == 0x90 && b > 0) press(a, settings);
    else if (kind == 0x80 || kind == 0x90) release(a, settings);
    else if (kind == 0xb0 && a == 64) pedal = b >= 64;
    else if (kind == 0xb0 && (a == 120 || a == 123)) { down.reset(); pedal = false; }
    if (down.none()) { isChord = false; sounds = sounds && pedal; }
  }

  /// Where the song is at sample `now`: `beat` in quarter notes. NAN, or a tempo of 0, for what the host doesn't know.
  void song(double newTempo, double newBeat, bool moving, Sample now, double rate) {
    const bool places = moving && std::isfinite(newBeat) && newTempo > 0;
    // It starts, or goes round a cycle: not where it was heading for.
    if (places && (!leads || std::fabs(newBeat - beatAt(now, rate)) > 0.02)) jumped = true;
    tempo = newTempo > 0 ? newTempo : 0;
    beat = newBeat; at = now; isMoving = moving; leads = places;
  }

  /// The sound is asked for now.
  bool open() const {
    const int asks = asked.load(std::memory_order_relaxed);
    switch (asks & 3) {
      case CHROMA_WITH_KEYS: return sounds;
      case CHROMA_WITH_SONG: return isMoving;
      default: return true;
    }
  }
  /// The song has a place that the steps and the path keep to.
  bool leading() const { return leads && follows(); }
  /// Once for each key pressed while none was down: a note of its own, also when the pedal holds the one before.
  bool takeStrike() { return std::exchange(struck, false); }
  /// Once for each start and each jump of the song.
  bool takeJump() { return std::exchange(jumped, false); }
  double beatAt(Sample now, double rate) const { return beat + static_cast<double>(now - at) / rate * tempo / 60; }
  /// The sample a beat falls on.
  double sampleOf(double which, double rate) const { return static_cast<double>(at) + (which - beat) * 60 / tempo * rate; }

  /// Lays the key and the tempo over the settings. `heard` is whether the engine sounds.
  void put(Settings &s, bool heard) {
    if (tempo > 0 && follows()) s.values[FIRST[CHROMA_BPM]] = std::clamp(tempo, INFO[CHROMA_BPM].min, INFO[CHROMA_BPM].max);
    if (!heard) s.values[FIRST[CHROMA_DRONE_ENABLED]] = s.values[FIRST[CHROMA_SEQ_ENABLED]] = 0;
    if (key < 0 || !(asked.load(std::memory_order_relaxed) & 4)) return;
    // Moved by hand or by the song since: that is the newer wish, once no key is down.
    if (down.none() && !(Own(s) == own)) { key = -1; return; }
    // The drone goes along, the nearest way: its first voice to the key.
    const double first = 69 + 12 * std::log2(s.get(CHROMA_DRONE_FREQ) / 440);
    const int up = ((key - static_cast<int>(std::floor(first + 0.5))) % 12 + 18) % 12 - 6;
    for (int k = 0; k < INFO[CHROMA_DRONE_FREQ].count; k++) s.values[FIRST[CHROMA_DRONE_FREQ] + k] *= std::exp2(up / 12.0);
    // So does a score's lowest note.
    double &low = s.values[FIRST[CHROMA_SCORE_LOW]];
    const int away = ((key - static_cast<int>(std::floor(69 + 12 * std::log2(low / 440) + 0.5))) % 12 + 18) % 12 - 6;
    low = 440 * std::exp2((std::round(69 + 12 * std::log2(low / 440)) + away - 69) / 12);
    low = std::clamp(low < INFO[CHROMA_SCORE_LOW].min ? 2 * low : low > INFO[CHROMA_SCORE_LOW].max ? low / 2 : low, INFO[CHROMA_SCORE_LOW].min, INFO[CHROMA_SCORE_LOW].max);
    int note = key;
    while (note < 28) note += 12; // E1 to B4: where sixteen voices above the root can be heard
    while (note > 71) note -= 12;
    s.values[FIRST[CHROMA_BASE_FREQ]] = 440 * std::exp2((note - 69) / 12.0);
    s.values[FIRST[CHROMA_ROOT_NOTE]] = key % 12;
    s.values[FIRST[CHROMA_SCALE_LOCKED]] = 1;
    if (scale >= 0) s.values[FIRST[CHROMA_SCALE]] = scale;
  }

private:
  /// What a key lies over.
  struct Own {
    Own() = default;
    explicit Own(const Settings &s) : base(s.get(CHROMA_BASE_FREQ)), root(s.get(CHROMA_ROOT_NOTE)), scale(s.get(CHROMA_SCALE)), locked(s.get(CHROMA_SCALE_LOCKED)), low(s.get(CHROMA_SCORE_LOW)) {}
    double base = 0, root = 0, scale = 0, locked = 0, low = 0;
    bool operator==(const Own &) const = default;
  };
  std::atomic<int> asked{0}; // 16 once asked, with how it plays, 4 for keys that pick the key and 8 for the host's tempo
  std::bitset<128> down;
  uint32_t order[128]{}, presses = 0; // when each key was pressed, by count
  bool pedal = false, sounds = false, struck = false, isChord = false; // `sounds` while a key or the pedal holds a note
  int key = -1, scale = -1; // a MIDI note, and a place in SCALES or -1 to keep the patch's
  Own own;
  double tempo = 0, beat = 0;
  Sample at = 0;
  bool isMoving = false, leads = false, jumped = false;

  bool follows() const { return asked.load(std::memory_order_relaxed) & 8; }

  void press(int note, const Settings &s) {
    struck = struck || down.none();
    sounds = true;
    down.set(static_cast<size_t>(note));
    order[note] = ++presses;
    pick(note);
    own = Own(s);
  }
  void release(int note, const Settings &s) {
    down.reset(static_cast<size_t>(note));
    // A chord is let go of finger by finger, which is no new key. Of single notes, the one held longest under it returns.
    if (isChord || down.none() || note != key) return;
    int newest = -1;
    for (int k = 0; k < 128; k++) if (down[static_cast<size_t>(k)] && (newest < 0 || order[k] > order[newest])) newest = k;
    pick(newest);
    own = Own(s);
  }
  /// One key is the root. Three or more held are a chord: its lowest key is the root, and the
  /// scale is the smallest that has all its notes.
  void pick(int note) {
    key = note;
    scale = -1;
    if (down.count() < 3) return;
    isChord = true;
    key = 0;
    while (!down[static_cast<size_t>(key)]) key++;
    int notes = 0;
    for (int k = key; k < 128; k++) if (down[static_cast<size_t>(k)]) notes |= 1 << (k - key) % 12;
    for (int n = 0; n < SCALE_COUNT; n++) {
      int has = 0;
      for (int k = 0; k < SCALES[n].count; k++) has |= 1 << SCALES[n].notes[k];
      if (SCALES[n].count < 12 && !(notes & ~has) && (scale < 0 || SCALES[n].count < SCALES[scale].count)) scale = n;
    }
  }
};

} // namespace chroma
