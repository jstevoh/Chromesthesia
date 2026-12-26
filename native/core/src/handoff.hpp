// Hands objects from other threads to the audio thread, and the ones they replace back, so that
// nothing is made or freed on the audio thread and neither side waits for the other.
#pragma once
#include <atomic>
#include <utility>

namespace chroma {

template <class T> class Handoff {
public:
  ~Handoff() { delete next.load(); sweep(); }
  /// Any thread but the audio one. What the audio thread never got to is freed here.
  void give(T x) { sweep(); delete next.exchange(new Held{std::move(x), nullptr}, std::memory_order_acq_rel); }
  /// Audio thread: whether there is something to take.
  bool waiting() const { return next.load(std::memory_order_relaxed); }
  /// Audio thread: calls `use` with what was given, which swaps out what it held.
  template <class F> void take(F use) {
    if (!next.load(std::memory_order_relaxed)) return;
    Held *x = next.exchange(nullptr, std::memory_order_acquire);
    if (!x) return;
    use(x->value);
    x->after = spent.load(std::memory_order_relaxed);
    while (!spent.compare_exchange_weak(x->after, x, std::memory_order_release, std::memory_order_relaxed)) {}
  }
private:
  struct Held { T value; Held *after; };
  std::atomic<Held *> next{nullptr}, spent{nullptr};
  void sweep() { for (Held *x = spent.exchange(nullptr, std::memory_order_acquire); x;) { Held *after = x->after; delete x; x = after; } }
};

} // namespace chroma
