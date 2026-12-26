#include "rack.hpp"

namespace chroma {
namespace {
constexpr double RACK_LEVEL = 0.5;              // the Rack's patches beside the scanner's others
constexpr double TRIM[] = {1.1, 1.3, 1.8, 1.5}; // the four instruments at one loudness
constexpr double BUS_GAIN = 2.2;                // the Rack level with the oscillators at the bus

constexpr double MIN_GAP = 0.09;  // s between strikes of one voice: sixteenths up to 160 BPM
constexpr double NEW_NOTE = 0.8;  // semitones: less than the smallest step of a scale, more than drift
constexpr double ROLL = 0.045;    // s between notes that land together, at full strum
} // namespace

// ---------- The voices ----------

RackEngine::RackEngine(double r) : rate(r), space(r), bay(r, SIXTEEN, 101), more(r, VOICES - SIXTEEN, 401) {
  voices.reserve(VOICES);
  for (int i = 0; i < VOICES; i++) voices.emplace_back(rate, i);
}

void RackEngine::set(const RackSettings &s) {
  const RackModel was = settings.model, bedWas = bed.model;
  settings = s;
  bed = bedOf(s);
  for (int k = 0; k < VOICES; k++) if ((playsBed(k) ? bedWas : was) != of(k).model) voices[static_cast<size_t>(k)].silence();
}

void RackEngine::push(const RackEvent &e) {
  if (events.full()) apply(events.pop()); // a little early, rather than lost: a lost close would hang
  events.insert(e);
}

void RackEngine::release() {
  events.clear();
  for (RackVoice &v : voices) v.open = false;
}

void RackEngine::clear() {
  release();
  for (RackVoice &v : voices) v.silence();
  space.clear();
}

void RackEngine::apply(const RackEvent &e) {
  RackVoice &v = voices[static_cast<size_t>(e.voice)];
  v.hz = std::clamp(e.hz, 28.0, rate * 0.2); v.level = e.level; v.bright = e.bright; v.pan = e.pan; v.open = e.open;
  (e.voice < SIXTEEN ? bay : more).hear(e.voice % SIXTEEN, e.bright, v.hz);
  now[e.voice] = dialsOf(e.voice);
  if (e.strike) v.strike(now[e.voice]);
}

/// What is worked out once a block, when the notes that start with it are in.
void RackEngine::startBlock() {
  double sounding = 0;
  for (int k = 0; k < VOICES; k++) {
    RackVoice &v = voices[static_cast<size_t>(k)];
    if (k >= SIXTEEN && v.quiet() && !v.open) { pans[k].at = v.pan; continue; }
    now[k] = dialsOf(k);
    sounding += std::min(1.0, v.loudness() * 5);
    Pan &p = pans[k];
    p.trim = TRIM[static_cast<int>(now[k].model)] * (playsBed(k) && settings.bed != RackModel::none ? 0.5 : 1);
    if (v.quiet() && !v.open) p.at = v.pan;
    const auto place = [&] { return (p.at * 0.8 + 1) * TAU / 8; };
    p.left = std::cos(place()); p.right = std::sin(place());
    p.at += (v.pan - p.at) * std::min(1.0, BLOCK / (rate * 0.12));
    p.leftStep = (std::cos(place()) - p.left) / BLOCK; p.rightStep = (std::sin(place()) - p.right) / BLOCK;
  }
  // More notes at once are each a little quieter, as on the scanner's own bus.
  const double to = 1 / std::sqrt(std::max(1.0, sounding));
  crowdStep = (to - crowd) * std::min(1.0, BLOCK / (rate * (to < crowd ? 0.03 : 0.4))) / BLOCK;
  spaceNow = bay.space(settings);
}

void RackEngine::process(float *left, float *right, Sample from, int n) {
  std::fill(left, left + n, 0.0f);
  std::fill(right, right + n, 0.0f);
  const bool starts = from % BLOCK == 0;
  if (starts) { bay.step(settings); more.step(settings); }
  for (int k = 0; k < n;) {
    while (events.due((static_cast<double>(from + k) + 0.5) / rate)) apply(events.pop());
    if (k == 0 && starts) startBlock();
    int to = n;
    if (const RackEvent *e = events.next()) to = static_cast<int>(std::clamp(std::ceil(e->at * rate - static_cast<double>(from) - 0.5), k + 1.0, static_cast<double>(n)));
    for (int i = 0; i < VOICES; i++) {
      RackVoice &v = voices[static_cast<size_t>(i)];
      Pan &p = pans[i];
      if (v.quiet() && !v.open) continue;
      float mono[BLOCK]{};
      v.render(mono, to - k, now[i]);
      const double in = static_cast<double>((from + k) % BLOCK);
      for (int j = 0; j < to - k; j++) {
        const double x = static_cast<double>(mono[j]) * p.trim, along = in + j + 1;
        left[k + j] = static_cast<float>(left[k + j] + x * (p.left + p.leftStep * along));
        right[k + j] = static_cast<float>(right[k + j] + x * (p.right + p.rightStep * along));
      }
    }
    k = to;
  }
  if ((from + n) % BLOCK == 0) for (RackVoice &v : voices) v.endBlock();
  for (int k = 0; k < n; k++) { crowd += crowdStep; left[k] = static_cast<float>(left[k] * crowd); right[k] = static_cast<float>(right[k] * crowd); }
  space.process(left, right, from, n, spaceNow);
  for (int k = 0; k < n; k++) {
    gain += (settings.level - gain) * 0.0005;
    const double out = RACK_LEVEL * 3 * gain;
    left[k] = static_cast<float>(soft(left[k] * out) / 1.5);
    right[k] = static_cast<float>(soft(right[k] * out) / 1.5);
  }
}

// ---------- The notes ----------

std::optional<RackEvent> Striker::read(int voice, double at, const ScanVoice &v, double strum) {
  auto &l = last[voice];
  if (!v.open && !l.sent) return std::nullopt;
  const bool moved = l.hz == 0 || std::fabs(12 * std::log2(v.hz / l.hz)) > NEW_NOTE;
  const bool strike = v.open && v.strike.value_or(!l.struck || moved) && at - l.at >= MIN_GAP;
  // A strike that is still rolling comes first: a close that overtook it would leave the
  // note it starts held for ever.
  double when = std::max(at, l.due);
  if (strike) {
    if (at - rollAt > 0.03) { rollAt = at; rolled = 0; }
    when = std::max(when, at + rolled++ * ROLL * strum);
    l.due = when; l.at = at; l.struck = true;
  } else if (!v.open) l.struck = false;
  // A note keeps its pitch while a new one waits to be struck, and while it rings out.
  if (strike || (v.open && !moved)) l.hz = v.hz;
  l.sent = v.open;
  return RackEvent{when, voice, l.hz != 0 ? l.hz : v.hz, v.level, v.bright, v.pan, v.open, strike};
}

// ---------- The Rack ----------

void Rack::set(const std::optional<RackSettings> &s, Sample now) {
  if (s) { engine.set(*s); strum = s->strum; }
  if (s.has_value() == on) return;
  on = s.has_value();
  release();
  oscillators.to(on ? 0 : 1, static_cast<double>(now), 0.03 * rate);
  level.to(on ? BUS_GAIN : 0, static_cast<double>(now), 0.03 * rate);
}

std::optional<RackEvent> Rack::voice(int i, double at, const ScanVoice &v) {
  if (!on) return std::nullopt;
  // Stopped long enough to be silent, and then left standing: what still rang is over.
  if (stopped && at - static_cast<double>(*stopped) > 0.4 * rate) engine.clear();
  stopped.reset();
  const auto e = striker.read(i, at / rate, v, strum);
  if (e) engine.push(*e);
  return e;
}

void Rack::stop(Sample now) {
  release();
  if (!stopped) stopped = now;
}

void Rack::render(float *left, float *right, Sample from, int n) {
  float osc[BLOCK], own[BLOCK], l[BLOCK], r[BLOCK];
  oscillators.fill(osc, from, n);
  level.fill(own, from, n);
  engine.process(l, r, from, n);
  for (int k = 0; k < n; k++) { left[k] = left[k] * osc[k] + l[k] * own[k]; right[k] = right[k] * osc[k] + r[k] * own[k]; }
}

} // namespace chroma
