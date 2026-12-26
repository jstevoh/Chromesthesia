// The plug-in without its format and without its window: the engine, the patch and picture it plays, what a song saves of
// them, and what the host must hear of. Main thread only, but where it says otherwise.
#pragma once
#include "library.hpp"
#include "platform.hpp"
#include <array>
#include <atomic>
#include <functional>
#include <utility>

namespace chroma::desktop {

/// How keys and the song play it. Part of the song, not of a patch.
struct Playing {
  ChromaPlays plays = CHROMA_WITH_KEYS;
  bool keysPick = true, followsTempo = true;
  bool operator==(const Playing &) const = default;
};

/// What the window did, for the host to record.
struct Edit {
  enum class Kind : uint8_t { begin, value, end } kind;
  uint32_t address;
  double value;
};

/// One thread writes, one reads, nobody waits.
class EditQueue {
public:
  bool put(const Edit &edit) {
    const size_t at = written.load(std::memory_order_relaxed);
    if (at - read.load(std::memory_order_acquire) >= all.size()) return false;
    all[at % all.size()] = edit;
    written.store(at + 1, std::memory_order_release);
    return true;
  }
  const Edit *next() const {
    const size_t at = read.load(std::memory_order_relaxed);
    return at == written.load(std::memory_order_acquire) ? nullptr : &all[at % all.size()];
  }
  void took() { read.store(read.load(std::memory_order_relaxed) + 1, std::memory_order_release); }

private:
  std::array<Edit, 1024> all{};
  std::atomic<size_t> written{0}, read{0};
};

class Instrument {
public:
  /// The shape every picture is shown and scanned in, width over height. The sound hangs on it, so it is the same in
  /// every window and with none. The app's plug-in has the same.
  static constexpr double SHAPE = 1.6;
  struct Demo { const char *file, *name; };
  static constexpr Demo DEMOS[] = {{"lake", "Lake at Dusk"}, {"rose-window", "Rose Window"}, {"night-city", "Night City"}, {"meadow", "Meadow"}, {"aurora", "Aurora"}};

  explicit Instrument(const Library &library = Library::shipped());
  ~Instrument();
  Instrument(const Instrument &) = delete;
  Instrument &operator=(const Instrument &) = delete;

  const Library &library;
  ChromaEngine *engine() const { return core; }
  /// For the host: every number may have changed (`all`), or the song has something new to save.
  std::function<void(bool all)> onChange;
  /// The host should come and take the edits.
  std::function<void()> onEdit;
  EditQueue edits; // written by the main thread, read by whichever thread the host asks on

  /// Before it plays: at this rate, and with nothing of what played before still ringing.
  void prepare(double rate);
  double sampleRate() const { return rate; }
  void stop();

  // ---------- The audio thread ----------
  void render(float *left, float *right, int frames) { hasRendered.store(true, std::memory_order_relaxed); chroma_render(core, left, right, frames); }
  /// From the host's automation. One that is being dragged in the window waits: the host is only saying it back.
  void hostMoves(uint32_t address, double value);

  // ---------- The sound ----------
  const Patch &patch() const { return loaded; }
  bool isChanged() const;
  void load(const Patch &next);
  void step(int by);
  void play(const Drone &drone);
  const Drone *drone() const { return library.drone(sound.fields); }
  Playing playing() const { return how; }
  void setPlaying(const Playing &next);

  /// A control moved in the window, between `hold` and `letGo`.
  void hold(const Control &control);
  void move(const Control &control, double value);
  void letGo();
  /// All three.
  void set(const Control &control, double value) { hold(control); move(control, value); letGo(); }
  /// Another effect, with its sliders where they usually are.
  void choose(const Control &slot, int effect);

  // ---------- The picture ----------
  std::shared_ptr<const Image> picture() const { return shown; }
  const std::string &pictureName() const { return name; }
  bool isDemo(const char *file) const { return photo.empty() && demo == file; }
  void showDemo(const std::string &file);
  /// A person's own: false when it is none. The song keeps a JPEG of the part that shows.
  bool showPhoto(std::string_view file, const std::string &name);

  // ---------- The song ----------
  /// The keys are those of the app's plug-in (ChromaUnit/Song.swift).
  std::string save() const;
  bool restore(std::string_view song);

private:
  double rate = 48000;
  ChromaEngine *core;
  bool isOn = false;
  std::atomic<bool> hasRendered{false};
  std::atomic<uint32_t> held{0}; // an address + 1, or 0
  Patch loaded, sound; // the patch as it was loaded, and with what was set when the song was opened
  Playing how;
  std::string demo, photo, name; // `photo` is a JPEG
  std::shared_ptr<const Image> shown;

  void start(Patch patch, Patch withChanges);
  void give(const Image &image);
  bool open(std::string_view file);
  void tell();
};

} // namespace chroma::desktop
