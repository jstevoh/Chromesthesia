#include "rack_section.hpp"

namespace chroma {
namespace {
// Struck and held notes brought to about the loudness of the oscillator they replace.
constexpr double STRUCK[] = {1.5, 2, 1.8, 1.6}, HELD[] = {1.5, 1.8, 3, 0.55};
constexpr double STRIKE = 0.7; // how hard the notes are struck: the bank is levelled for this
constexpr double FADE = 0.03;
constexpr double HANDOVER = 0.02; // s a sounding voice takes to fade before it gives way to another instrument or to none
constexpr RackBank::Models NONE = {RackModel::none, RackModel::none, RackModel::none, RackModel::none};
} // namespace

RackSettings sectionDials(const Settings &s, int first) {
  const auto at = [first](int droneId) { return first + droneId - CHROMA_DRONE_RACK_TIMBRE; };
  static_assert(CHROMA_SEQ_RACK_CABLE_AMOUNT - CHROMA_SEQ_RACK_TIMBRE == CHROMA_DRONE_RACK_CABLE_AMOUNT - CHROMA_DRONE_RACK_TIMBRE);
  RackSettings r;
  r.timbre = s.get(at(CHROMA_DRONE_RACK_TIMBRE)); r.tone = s.get(at(CHROMA_DRONE_RACK_TONE)); r.decay = s.get(at(CHROMA_DRONE_RACK_DECAY)); r.hold = s.get(at(CHROMA_DRONE_RACK_HOLD));
  r.body = s.get(at(CHROMA_DRONE_RACK_BODY)); r.drift = s.get(at(CHROMA_DRONE_RACK_DRIFT)); r.space = s.get(at(CHROMA_DRONE_RACK_SPACE)); r.size = s.get(at(CHROMA_DRONE_RACK_SIZE));
  r.shimmer = s.get(at(CHROMA_DRONE_RACK_SHIMMER)); r.echo = s.get(at(CHROMA_DRONE_RACK_ECHO)); r.echoTime = s.get(at(CHROMA_DRONE_RACK_ECHO_TIME)); r.echoFeedback = s.get(at(CHROMA_DRONE_RACK_ECHO_FEEDBACK));
  r.rate = s.get(at(CHROMA_DRONE_RACK_RATE));
  for (int i = 0; i < MAX_CABLES; i++) r.cables[static_cast<size_t>(i)] = {s.choice<CableFrom>(at(CHROMA_DRONE_RACK_CABLE_FROM), i), s.choice<CableTo>(at(CHROMA_DRONE_RACK_CABLE_TO), i), s.get(at(CHROMA_DRONE_RACK_CABLE_AMOUNT), i)};
  return r;
}

// ---------- Four voices ----------

RackBank::RackBank(double r) : rate(r), models(NONE), asked(NONE), full(static_cast<int>(std::ceil(r * HANDOVER))), bay(r, VOICES, 211) {
  share.fill(full);
  voices.reserve(VOICES);
  for (int i = 0; i < VOICES; i++) { voices.emplace_back(rate, i + 31); voices.back().follow = true; }
}

void RackBank::set(const Models &to, const RackSettings &dials) {
  for (size_t k = 0; k < VOICES; k++) {
    const bool told = to[k] != asked[k];
    asked[k] = to[k];
    next[k] = dials;
    next[k].model = to[k];
    next[k].attack = 0;
    if (!leaving(k)) { settings[k] = next[k]; play(k); }
    // A silent one has nothing to fade. Asked only once, or how often this is called would count.
    else if (models[k] == RackModel::none || (told && voices[k].quiet())) handOver(k);
  }
}

/// The voice has faded: it takes up what it was asked for.
void RackBank::handOver(size_t k) {
  voices[k].silence();
  models[k] = asked[k];
  settings[k] = next[k];
  now[k] = bay.voice(settings[k], static_cast<int>(k));
  share[k] = full;
  play(k);
}

void RackBank::play(size_t k) { while (waiting[k].next()) apply(waiting[k].pop()); }

void RackBank::push(const RackEvent &e) {
  if (e.strike) events.drop(e.voice, e.at);
  if (events.full()) apply(events.pop());
  events.insert(e);
}

void RackBank::release() {
  events.clear();
  for (auto &w : waiting) w.clear();
  for (RackVoice &v : voices) v.open = false;
}

void RackBank::apply(const RackEvent &e) {
  const size_t k = static_cast<size_t>(e.voice);
  if (leaving(k)) {
    if (waiting[k].full()) waiting[k].pop();
    waiting[k].insert(e);
    return;
  }
  RackVoice &v = voices[k];
  v.hz = std::clamp(e.hz, 28.0, rate * 0.2); v.level = e.level; v.bright = e.bright; v.open = e.open;
  bay.hear(e.voice, e.bright, v.hz);
  now[k] = bay.voice(settings[k], e.voice);
  if (e.strike && models[k] != RackModel::none) v.strike(now[k]);
}

void RackBank::process(float *const out[VOICES], Sample from, int n) {
  if (from % BLOCK == 0) {
    phase = std::fmod(phase + lfoHz * BLOCK / rate, 1);
    swing += (lfoCents - swing) * std::min(1.0, BLOCK / (rate * 0.1));
    for (RackVoice &v : voices) v.bend = swing * std::sin(TAU * phase);
    bay.step(settings[0]);
    for (size_t k = 0; k < VOICES; k++) now[k] = bay.voice(settings[k], static_cast<int>(k));
  }
  for (int k = 0; k < VOICES; k++) std::fill(out[k], out[k] + n, 0.0f);
  for (int at = 0; at < n;) {
    while (events.due((static_cast<double>(from + at) + 0.5) / rate)) apply(events.pop());
    int to = n;
    if (const RackEvent *e = events.next()) to = static_cast<int>(std::clamp(std::ceil(e->at * rate - static_cast<double>(from) - 0.5), at + 1.0, static_cast<double>(n)));
    for (size_t k = 0; k < VOICES; k++) if (leaving(k)) to = std::min(to, at + std::max(1, share[k]));
    for (size_t k = 0; k < VOICES; k++) {
      if (models[k] == RackModel::none) continue;
      const int model = static_cast<int>(models[k]);
      const double trim = STRUCK[model] + (HELD[model] - STRUCK[model]) * now[k].hold;
      voices[k].render(out[k] + at, to - at, now[k]);
      for (int i = at; i < to; i++) out[k][i] = static_cast<float>(soft(out[k][i] * trim));
      if (!leaving(k) && share[k] == full) continue;
      for (int i = at; i < to; i++) {
        share[k] = std::clamp(share[k] + (leaving(k) ? -1 : 1), 0, full);
        out[k][i] = static_cast<float>(out[k][i] * (static_cast<double>(share[k]) / full));
      }
      if (leaving(k) && !share[k]) handOver(k);
    }
    at = to;
  }
  if ((from + n) % BLOCK == 0) for (RackVoice &v : voices) v.endBlock();
}

// ---------- The section ----------

RackSection::RackSection(double r) : rate(r), bank(r), room(r), bay(r, 0, 307), models(NONE), oscillators(VOICES, Glide(1)), racks(VOICES, Glide(0)) {}

void RackSection::set(const Models &next, const RackSettings &d, Sample now) {
  const Models before = models;
  models = next;
  dials = d;
  bank.set(models, dials);
  const double t = static_cast<double>(now);
  for (int i = 0; i < VOICES; i++) {
    const size_t k = static_cast<size_t>(i);
    const bool rack = models[k] != RackModel::none;
    if (rack != (before[k] != RackModel::none)) { oscillators[k].to(rack ? 0 : 1, t, FADE * rate); racks[k].to(rack ? 1 : 0, t, FADE * rate); }
    if (rack && models[k] != before[k]) start(i, now);
  }
  if (const bool any = models != NONE; any != on) {
    on = any;
    dry.to(on ? 0 : 1, t, FADE * rate); wet.to(on ? 1 : 0, t, FADE * rate);
  }
}

/// A voice that takes over a held note starts it afresh.
void RackSection::start(int i, Sample now) {
  if (held[i].open) bank.push({static_cast<double>(now) / rate, i, held[i].hz, STRIKE, 0.7, 0, true, true});
}

void RackSection::hold(int i, bool open, double hz, Sample now, double after) {
  const Held was = held[i];
  if ((!open && !was.open) || (open == was.open && hz == was.hz)) return;
  held[i] = {hz, open};
  if (models[static_cast<size_t>(i)] != RackModel::none) bank.push({static_cast<double>(now) / rate + (open ? 0 : after), i, hz, STRIKE, 0.7, 0, open, open && !was.open});
}

void RackSection::step(int i, double at, double hz, double volume, double length) {
  if (models[static_cast<size_t>(i)] == RackModel::none) return;
  RackEvent e{at / rate, i, hz, STRIKE, std::min(1.0, 0.35 + 0.65 * volume), 0, true, true};
  bank.push(e);
  e.at += length; e.open = e.strike = false;
  bank.push(e);
}

void RackSection::voices(Sample from, int n) {
  float *out[VOICES], gain[BLOCK];
  for (size_t k = 0; k < VOICES; k++) out[k] = sounds[k].data();
  bank.process(out, from, n);
  for (size_t k = 0; k < VOICES; k++) {
    oscillators[k].fill(gains[k].data(), from, n);
    racks[k].fill(gain, from, n);
    for (int i = 0; i < n; i++) out[k][i] *= gain[i];
  }
}

void RackSection::space(float *left, float *right, Sample from, int n) {
  float l[BLOCK], r[BLOCK], a[BLOCK], b[BLOCK];
  if (from % BLOCK == 0) { bay.step(dials); roomNow = bay.space(dials); }
  dry.fill(a, from, n);
  wet.fill(b, from, n);
  // Once the last Rack voice has faded it hears nothing new, and falls asleep when what rang has gone.
  for (int i = 0; i < n; i++) { const bool heard = on || b[i] > 0; l[i] = heard ? left[i] : 0; r[i] = heard ? right[i] : 0; }
  room.process(l, r, from, n, roomNow);
  for (int i = 0; i < n; i++) { left[i] = left[i] * a[i] + l[i] * b[i]; right[i] = right[i] * a[i] + r[i] * b[i]; }
}

} // namespace chroma
