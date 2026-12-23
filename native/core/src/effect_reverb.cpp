#include "effect_reverb.hpp"
#include "noise.hpp"
#include <chrono>
#include <cmath>

namespace chroma {
namespace {
constexpr uint32_t SEED = 1; // of every impulse, so that a patch sounds the same each time
constexpr Sound SILENCE{};
constexpr auto WAIT = std::chrono::milliseconds(150); // after the last move of a slider

/// An impulse that swells instead of dying away.
Stereo reverseImpulse(double rate, double seconds) {
  const auto length = static_cast<size_t>(rate * seconds);
  Stereo made{std::vector<float>(length), std::vector<float>(length)};
  Noise noise(SEED);
  for (auto *side : {&made.left, &made.right})
    for (size_t i = 0; i < length; i++) (*side)[i] = static_cast<float>(noise.next() * std::pow(static_cast<double>(i) / static_cast<double>(length), 1.5) * 0.8);
  return made;
}
} // namespace

Reverb::Reverb(double r, std::shared_ptr<Workshop> w) : rate(r), workshop(std::move(w)) {
  if (!workshop) return;
  const std::lock_guard lock(workshop->door);
  workshop->reverbs.push_back(this);
}
Reverb::~Reverb() {
  if (!workshop) return;
  const std::lock_guard lock(workshop->door);
  std::erase(workshop->reverbs, this);
}

void Reverb::make(const Recipe &r) {
  const std::lock_guard lock(making);
  if (!(r == last) || !impulse) {
    impulse = std::make_shared<const Impulse>(r.kind == 1 ? roomImpulse(rate, r.seconds, r.decay, r.brightness, SEED) : reverseImpulse(rate, r.seconds), rate);
    last = r;
  }
  ready.give({r, std::make_unique<Convolver>(impulse)});
}
void Reverb::prepare(const Recipe &r) { if (r.kind != 0) make(r); }

void Reverb::start(const Recipe &r) {
  wanted = r;
  asked = {};
  for (Playing &p : playing) p.heard = false;
}

void Reverb::look(Sample now) {
  if (playing[0].heard && playing[0].made.recipe == wanted) { asked = {}; return; } // what is ready is for later
  ready.take([&](Made &made) {
    if (!(made.recipe == wanted)) return; // the slider has moved on
    // The one that fades goes back to be freed, and the others move along.
    if (playing[1].heard) playing[1].level.to(0, static_cast<double>(now), 0.1 * rate);
    std::swap(playing[2], playing[1]);
    std::swap(playing[1], playing[0]);
    std::swap(playing[0].made, made);
    playing[0].level = Glide(1);
    playing[0].heard = true;
  });
  const bool there = playing[0].heard;
  if ((there && playing[0].made.recipe == wanted) || asked == wanted || !workshop) return;
  asked = wanted;
  order[0].store(wanted.kind, std::memory_order_relaxed); order[1].store(wanted.seconds, std::memory_order_relaxed);
  order[2].store(wanted.decay, std::memory_order_relaxed); order[3].store(wanted.brightness, std::memory_order_relaxed);
  hurry.store(!there, std::memory_order_relaxed);
  orders.fetch_add(1, std::memory_order_release);
  workshop->ring();
}

void Reverb::render(const Sound &in, Sound &out, Sample from, int n) {
  for (int c = 0; c < 2; c++) std::fill(out[c], out[c] + n, 0.0f);
  for (int k = 0; k < ROOM; k++) {
    Playing &p = playing[k];
    if (!p.heard) continue;
    const Sound &goes = k == 0 ? in : SILENCE;
    Sound comes;
    p.made.reverb->render(goes[0], goes[1], comes[0], comes[1], n);
    if (!p.level.still() || p.level.now() != 1) scale(comes, p.level, from, n);
    add(out, comes, n);
  }
}

Workshop::Workshop() : worker([this] { work(); }) {}
Workshop::~Workshop() {
  closing.store(true, std::memory_order_release);
  ring();
  worker.join();
}

void Workshop::work() {
  for (uint32_t heard = 0; !closing.load(std::memory_order_acquire);) {
    bell.wait(heard, std::memory_order_acquire);
    heard = bell.load(std::memory_order_acquire);
    const std::lock_guard lock(door);
    for (Reverb *r : reverbs) {
      while (!closing.load(std::memory_order_acquire)) {
        const uint32_t number = r->orders.load(std::memory_order_acquire);
        if (number == r->answered) break;
        if (!r->hurry.load(std::memory_order_relaxed)) std::this_thread::sleep_for(WAIT);
        const Recipe wanted{r->order[0].load(std::memory_order_relaxed), r->order[1].load(std::memory_order_relaxed), r->order[2].load(std::memory_order_relaxed), r->order[3].load(std::memory_order_relaxed)};
        std::atomic_thread_fence(std::memory_order_acquire);
        if (r->orders.load(std::memory_order_relaxed) != number) continue; // it moved again
        r->make(wanted);
        r->answered = number;
      }
    }
  }
}

} // namespace chroma
