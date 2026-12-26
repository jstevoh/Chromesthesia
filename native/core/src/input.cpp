#include "input.hpp"

namespace chroma {
namespace {
constexpr double PI = 3.141592653589793;
constexpr double KEPT = 4;       // seconds
constexpr double SPARE = 0.02;   // seconds a piece may come late
constexpr double ALLOWED = 0.04; // seconds it may be off its place before it is moved
constexpr double MOST_CUSHION = 0.1;

double bessel(double x) { double sum = 1, part = 1; for (int k = 1; part > 1e-12 * sum; k++) { part *= x * x / (4.0 * k * k); sum += part; } return sum; }
/// From 0 to 1 over a block.
float fade(int k) { return static_cast<float>(0.5 - 0.5 * std::cos(PI * (k + 0.5) / BLOCK)); }
} // namespace

Input::Input(double r, double engineRate) : rate(std::clamp(r, 1000.0, 768000.0)), step(rate / engineRate), size(1) {
  while (static_cast<double>(size) < KEPT * rate) size *= 2;
  samples = std::make_unique<std::atomic<float>[]>(static_cast<size_t>(2 * size)); // all zero
  if (step == 1) return;
  // A lowpass under the lower of the two rates' limits, 24 of its zeros wide on either side.
  const double limit = 0.94 / std::max(1.0, step), beta = 9;
  half = static_cast<int>(std::ceil(24 * std::max(1.0, step)));
  kernel.resize(static_cast<size_t>(2 * half) * (PHASES + 1));
  for (int p = 0; p <= PHASES; p++) {
    float *row = &kernel[static_cast<size_t>(p) * static_cast<size_t>(2 * half)];
    double sum = 0;
    for (int k = 0; k < 2 * half; k++) {
      const double x = k - half + 1 - static_cast<double>(p) / PHASES, w = x / half, a = PI * limit * x;
      const double v = std::fabs(w) >= 1 ? 0 : (a == 0 ? 1 : std::sin(a) / a) * bessel(beta * std::sqrt(1 - w * w));
      row[k] = static_cast<float>(v);
      sum += v;
    }
    for (int k = 0; k < 2 * half; k++) row[k] = static_cast<float>(row[k] / sum);
  }
}

void Input::write(const float *left, const float *right, int n, double ahead, bool fresh) {
  if (n <= 0) return;
  const int64_t start = end.load(std::memory_order_relaxed);
  edition.fetch_add(1, std::memory_order_relaxed);
  std::atomic_thread_fence(std::memory_order_release);
  for (int k = 0; k < n; k++) {
    const size_t to = static_cast<size_t>((start + k) & (size - 1)) * 2;
    samples[to].store(left[k], std::memory_order_relaxed);
    samples[to + 1].store(right[k], std::memory_order_relaxed);
  }
  if (fresh) from.store(start, std::memory_order_relaxed);
  end.store(start + n, std::memory_order_relaxed);
  toldAt.store(heard.load(std::memory_order_relaxed), std::memory_order_relaxed);
  // The next piece comes only after as long as this one lasts.
  toldAhead.store(std::max(std::isfinite(ahead) ? ahead : 0, n / rate + SPARE), std::memory_order_relaxed);
  edition.fetch_add(1, std::memory_order_release);
}

bool Input::read(Told &told) const {
  const uint32_t before = edition.load(std::memory_order_acquire);
  if (before & 1) return false;
  const Told x{end.load(std::memory_order_relaxed), from.load(std::memory_order_relaxed), toldAt.load(std::memory_order_relaxed), toldAhead.load(std::memory_order_relaxed), before};
  std::atomic_thread_fence(std::memory_order_acquire);
  if (edition.load(std::memory_order_relaxed) != before) return false;
  told = x;
  return true;
}

void Input::at(double place, float &left, float &right) const {
  const double whole = std::floor(place);
  const int64_t i = static_cast<int64_t>(whole);
  if (!half) {
    const size_t k = static_cast<size_t>(i & (size - 1)) * 2;
    left = samples[k].load(std::memory_order_relaxed);
    right = samples[k + 1].load(std::memory_order_relaxed);
    return;
  }
  const double phase = (place - whole) * PHASES;
  const int p = std::min(static_cast<int>(phase), PHASES - 1);
  const float part = static_cast<float>(phase - p), *a = &kernel[static_cast<size_t>(p) * static_cast<size_t>(2 * half)], *b = a + 2 * half;
  float l = 0, r = 0;
  for (int k = 0; k < 2 * half; k++) {
    const size_t from = static_cast<size_t>((i - half + 1 + k) & (size - 1)) * 2;
    const float g = a[k] + (b[k] - a[k]) * part;
    l += g * samples[from].load(std::memory_order_relaxed);
    r += g * samples[from + 1].load(std::memory_order_relaxed);
  }
  left = l;
  right = r;
}

void InputPlayer::setLevel(double level, bool effects, double trim, Sample at) {
  if (level == isLevel && effects == isThrough && trim == isTrim) return;
  isLevel = level; isThrough = effects; isTrim = trim;
  // At once while nothing of it is heard.
  const auto glide = [&](Glide &g, double to) { if (now.on || then.on) g.to(to, static_cast<double>(at), 0.02 * rate); else g = Glide(to); };
  glide(direct, effects ? 0 : level);
  glide(through, effects ? level / trim : 0);
}

/// At the start of each block: what is to be heard by its end.
void InputPlayer::decide(bool playing) {
  now = then;
  const bool another = next.waiting();
  if (another && !now.on) {
    next.take([&](std::shared_ptr<Input> &x) { std::swap(x, input); });
    told = {};
    off = cushion = 0;
    ranOut = false;
  }
  fades = false;
  const auto stop = [&] { then.on = false; fades = now.on; };
  if (!input || !playing || (another && now.on)) return stop();

  const uint32_t before = told.edition;
  input->read(told);
  if (!told.edition) return stop(); // no piece yet
  const double r = input->rate, block = BLOCK * input->step, end = static_cast<double>(told.end), from = static_cast<double>(told.from);
  // The place that is due now.
  double due = end - (static_cast<double>(told.heard - input->heard.load(std::memory_order_relaxed)) * input->step + (told.ahead + cushion) * r);
  if (!input->half) due = std::round(due);
  // This block and the next, in which it may have to fade, are there already.
  const auto lasts = [&](double place, double until) { return place + 2 * block + input->half <= until; };
  const double oldest = std::max(0.0, end - static_cast<double>(input->size) * 0.75);
  const bool there = due >= std::max(from, oldest) && lasts(due, end);
  const auto move = [&] {
    then = {due, true};
    fades = true;
    off = 0;
  };
  if (!now.on) {
    if (ranOut && told.edition != before && told.from == ranOutIn) { cushion = std::min(cushion + SPARE, MOST_CUSHION); ranOut = false; return; }
    if (there) { ranOut = false; move(); }
    return;
  }
  const bool isOld = now.at < from; // it still plays what came before the last jump
  if (told.edition != before) off = isOld ? 0 : off + (now.at - due - off) * 0.1;
  if (there && (isOld || std::fabs(off) > ALLOWED * r)) return move();
  if (now.at < oldest) return stop();
  if (!lasts(now.at, isOld ? from : end)) {
    if (!isOld) { ranOut = true; ranOutIn = told.from; }
    stop();
  }
}

bool InputPlayer::render(Sample clock, int n, bool playing) {
  const int k0 = static_cast<int>(clock % BLOCK);
  if (k0 == 0) decide(playing);
  direct.fill(toMaster, clock, n);
  through.fill(toEffects, clock, n);
  if (input && playing) input->heard.store(input->heard.load(std::memory_order_relaxed) + n, std::memory_order_relaxed);
  if (!now.on && !then.on) return false;
  for (int k = 0; k < n; k++) {
    float a[2]{}, b[2]{};
    if (now.on) input->at(now.at, a[0], a[1]);
    if (fades) {
      if (then.on) input->at(then.at, b[0], b[1]);
      const float g = fade(k0 + k);
      for (int side = 0; side < 2; side++) a[side] += (b[side] - a[side]) * g;
    }
    sound[0][k] = a[0];
    sound[1][k] = a[1];
    now.at += input->step;
    if (fades) then.at += input->step; else then.at = now.at;
  }
  return true;
}

} // namespace chroma
