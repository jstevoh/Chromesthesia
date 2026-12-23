// The reverb of Space and Reverse: swapReverb and the impulses of src/audio/effectSettings.ts.
//
// An impulse is up to eight seconds of noise, too much to make on the audio thread. Loading a
// patch and pressing Play make it first (`prepare`), so it is there from the first sample. When
// a slider moves, by hand or by a host on the audio thread, the workshop's thread makes it a
// moment later: the sound going in moves to the new reverb and the old one rings out.
#pragma once
#include "convolver.hpp"
#include "dsp.hpp"
#include "effect_parts.hpp"
#include "handoff.hpp"
#include <atomic>
#include <memory>
#include <mutex>
#include <thread>
#include <vector>

namespace chroma {

/// What an impulse is made from.
struct Recipe {
  double kind = 0, seconds = 0, decay = 0, brightness = 0; // kind 1 is a room, 2 swells backwards, 0 none
  bool operator==(const Recipe &) const = default;
};

class Workshop;

class Reverb {
public:
  Reverb(double rate, std::shared_ptr<Workshop> workshop);
  ~Reverb();
  /// Control thread: a new reverb, made now, for the next start() with this recipe.
  void prepare(const Recipe &recipe);

  // ---------- The audio thread ----------
  /// Nothing rings on. What is wanted has to be prepared, or it comes a moment later.
  void start(const Recipe &recipe);
  void change(const Recipe &recipe) { wanted = recipe; }
  /// Takes what has been made, and asks for what hasn't.
  void look(Sample now);
  /// Only the reverb.
  void render(const Sound &in, Sound &out, Sample from, int n);

private:
  friend class Workshop;
  struct Made { Recipe recipe; std::unique_ptr<Convolver> reverb; };
  struct Playing { Made made; Glide level{1}; bool heard = false; };
  static constexpr int ROOM = 3; // the one that plays, the one before it, and one that fades
  double rate;
  std::shared_ptr<Workshop> workshop; // null: only what is prepared
  Handoff<Made> ready;
  Playing playing[ROOM];
  Recipe wanted, asked;

  // What the audio thread asks of the workshop.
  std::atomic<double> order[4]{};
  std::atomic<uint32_t> orders{0};
  std::atomic<bool> hurry{false}; // there is no reverb at all yet
  uint32_t answered = 0;          // the workshop's

  std::mutex making; // never the audio thread's
  Recipe last;
  std::shared_ptr<const Impulse> impulse;
  void make(const Recipe &recipe);
};

/// One thread for all the reverbs of an engine, asleep unless a slider moved.
class Workshop {
public:
  Workshop();
  ~Workshop();
private:
  friend class Reverb;
  std::mutex door;
  std::vector<Reverb *> reverbs;
  std::atomic<uint32_t> bell{0};
  std::atomic<bool> closing{false};
  std::thread worker;
  void ring() { bell.fetch_add(1, std::memory_order_release); bell.notify_one(); }
  void work();
};

} // namespace chroma
