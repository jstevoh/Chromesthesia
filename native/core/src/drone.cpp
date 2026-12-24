#include "drone.hpp"
#include <algorithm>
#include <cstring>
#include <iterator>
#include <numeric>

namespace chroma {
namespace {
constexpr double GLIDE = 0.1;    // s: how fast a setting gets there while a voice sounds
constexpr double DRIVE = 0.5;    // the voices reach the saturation at this level, whatever the volume
constexpr double BUDGET = 0.65;  // BUS_BUDGET.drone
constexpr double LEAD = 0.01;    // s: the gates move this much after the settings
constexpr double SHORTEST = 0.02, STOP_TAU = 0.3; // s
constexpr uint32_t ROOM = 2;     // the seed of its reverb's noise
constexpr double LFO_GONE = 2;   // s after which a depth that glides to nothing is nothing
constexpr double LFO_FLOOR = 60;  // Hz: the LFO shuts the filter no further than this
constexpr double LFO_MOST[] = {2000, 1, 1, 100, 10}; // by target: Hz, pan, share, cents, dB

constexpr int FIRST_ID = CHROMA_DRONE_ENABLED, LAST_ID = CHROMA_DRONE_RACK_CABLE_AMOUNT;

constexpr int FIRST_RACK_WAVE = 9; // in params.cpp's HELD_WAVE_NAMES, in RackModel's order
constexpr double STOP_HOLD = 3;    // s a Rack voice is held on for when playback stops, while the master fades

RackSettings dialsOf(const Settings &s) {
  RackSettings r = droneDials();
  r.timbre = s.get(CHROMA_DRONE_RACK_TIMBRE); r.tone = s.get(CHROMA_DRONE_RACK_TONE); r.decay = s.get(CHROMA_DRONE_RACK_DECAY); r.hold = s.get(CHROMA_DRONE_RACK_HOLD);
  r.body = s.get(CHROMA_DRONE_RACK_BODY); r.drift = s.get(CHROMA_DRONE_RACK_DRIFT); r.space = s.get(CHROMA_DRONE_RACK_SPACE); r.size = s.get(CHROMA_DRONE_RACK_SIZE);
  r.shimmer = s.get(CHROMA_DRONE_RACK_SHIMMER); r.echo = s.get(CHROMA_DRONE_RACK_ECHO); r.echoTime = s.get(CHROMA_DRONE_RACK_ECHO_TIME); r.echoFeedback = s.get(CHROMA_DRONE_RACK_ECHO_FEEDBACK);
  r.rate = s.get(CHROMA_DRONE_RACK_RATE);
  for (int i = 0; i < MAX_CABLES; i++) r.cables[static_cast<size_t>(i)] = {s.choice<CableFrom>(CHROMA_DRONE_RACK_CABLE_FROM, i), s.choice<CableTo>(CHROMA_DRONE_RACK_CABLE_TO, i), s.get(CHROMA_DRONE_RACK_CABLE_AMOUNT, i)};
  return r;
}

/// droneSaturation.ts's curve, worked out for each sample; it is held past ±8 as a shaper is.
struct Saturation {
  explicit Saturation(double amount) : mix(static_cast<float>(amount)), k(1 + 4 * mix), wet(mix * 0.3f / std::tanh(k * 0.3f)) {}
  float operator()(float x) const {
    x = std::clamp(x, -8.0f, 8.0f);
    return (1 - mix) * x + wet * std::tanh(k * x);
  }
  float mix, k, wet;
};
} // namespace

Drone::Drone(std::shared_ptr<const EffectShare> share) : rate(share->rate), waves(share->waves), lfo(rate), rack(rate), effects(share),
  room(std::make_shared<const Impulse>(roomImpulse(rate, 4, 1.2, 0.4, ROOM), rate)) {
  lfo.set(&waves->sine);
  voices.reserve(VOICES);
  for (int i = 0; i < VOICES; i++) { voices.emplace_back(rate); voices.back().osc.set(&waves->sine); voices.back().sub.set(&waves->square); }
}

void Drone::set(const Settings &s, bool plays, Sample at) {
  chosen = effectsOf(s);
  affected = std::any_of(std::begin(chosen.slots), std::end(chosen.slots), [](const EffectSettings::Slot &slot) { return slot.effect != 0; });
  const int first = FIRST[FIRST_ID], size = FIRST[LAST_ID + 1] - first;
  if (set_ && plays == playing && !std::memcmp(heard.values + first, s.values + first, static_cast<size_t>(size) * sizeof(double))) return;
  std::memcpy(heard.values + first, s.values + first, static_cast<size_t>(size) * sizeof(double));
  const double now = static_cast<double>(at), amount = s.get(CHROMA_DRONE_LFO_AMOUNT);
  const auto glide = [&](Glide &g, double to, bool fresh) { if (fresh) g.jump(to, now); else g.to(to, now, GLIDE * rate); };

  // A voice starting from silence starts on its settings; one sounding glides there. What the
  // voices share starts on its settings when all of them do.
  const double t = now + LEAD * rate;
  const bool wasOpen = open;
  playing = plays;
  open = playing && s.on(CHROMA_DRONE_ENABLED);
  bool fresh[VOICES], silent = true;
  for (size_t i = 0; i < VOICES; i++) { fresh[i] = !set_ || (open && !wasOpen && voices[i].gate.levelAt(t) < 0.001); silent = silent && fresh[i]; }

  // The LFO's depth is in its target's units. The tremolo never takes the shared gain above
  // DRIVE or below zero.
  const int target = s.choice(CHROMA_DRONE_LFO_TARGET);
  const double depth = std::min(LFO_MOST[target], amount), tremolo = target == VOLUME ? depth : 0;
  glide(lfoHz, s.get(CHROMA_DRONE_LFO_FREQ), !set_);
  for (int k = 0; k < TARGETS; k++) {
    Swing &swing = swings[k];
    const double to = k != target ? 0 : k == VOLUME ? DRIVE * tremolo / 2 : depth;
    if (!silent && !swing.on) swing.depth.jump(0, now);
    glide(swing.depth, to, silent);
    if (to > 0) { swing.on = true; swing.until = NEVER; }
    else if (swing.on && swing.until == NEVER) swing.until = at + static_cast<Sample>(LFO_GONE * rate);
    else if (at > swing.until) swing.on = false;
  }
  glide(shared, DRIVE * (1 - tremolo / 2), silent);
  glide(aboveFloor, std::max(0.0, s.get(CHROMA_DRONE_CUTOFF) - LFO_FLOOR), silent);
  saturation = s.get(CHROMA_DRONE_SATURATION);
  glide(level, s.get(CHROMA_DRONE_VOLUME) * std::pow(10, s.get(CHROMA_DRONE_TRIM) / 20) * BUDGET, !set_);

  sends = s.get(CHROMA_DRONE_REVERB_SEND) > 0;
  glide(send, s.get(CHROMA_DRONE_REVERB_SEND), false);

  RackSection::Models models;
  for (int i = 0; i < VOICES; i++) { const int wave = s.choice(CHROMA_DRONE_WAVE, i); models[static_cast<size_t>(i)] = wave < FIRST_RACK_WAVE ? RackModel::none : static_cast<RackModel>(wave - FIRST_RACK_WAVE); }
  rack.set(models, dialsOf(s), at);
  rack.bend(s.get(CHROMA_DRONE_LFO_FREQ), target == SPREAD ? depth : 0);

  for (int i = 0; i < VOICES; i++) {
    Voice &v = voices[static_cast<size_t>(i)];
    const bool starts = fresh[i];
    const Adsr adsr{std::max(SHORTEST, s.get(CHROMA_DRONE_ATTACK, i)), std::max(SHORTEST, s.get(CHROMA_DRONE_DECAY, i)), s.get(CHROMA_DRONE_SUSTAIN, i), std::max(SHORTEST, s.get(CHROMA_DRONE_RELEASE, i))};
    if (open) { if (wasOpen) v.gate.track(t, adsr.sustain); else v.gate.open(t, adsr); }
    else if (!playing) v.gate.fade(t, STOP_TAU);
    else if (wasOpen) v.gate.close(t, adsr.release);

    if (const int wave = s.choice(CHROMA_DRONE_WAVE, i); wave < FIRST_RACK_WAVE) v.osc.set(waves->pick(wave, i, 16, 0));
    const double hz = s.get(CHROMA_DRONE_FREQ, i), volume = s.get(CHROMA_DRONE_VOICE_VOLUME, i);
    glide(v.hz, hz, starts);
    const double cents = s.get(CHROMA_DRONE_DETUNE, i) + (i - 1.5) * s.get(CHROMA_DRONE_SPREAD) * 100;
    glide(v.cents, cents, starts);
    rack.hold(i, open, hz * std::pow(2, cents / 1200), at, playing ? s.get(CHROMA_DRONE_RELEASE, i) : STOP_HOLD);
    glide(v.cutoff, s.get(CHROMA_DRONE_CUTOFF), starts);
    glide(v.q, s.get(CHROMA_DRONE_RESONANCE), starts);
    glide(v.volume, volume, starts);
    glide(v.pan, s.get(CHROMA_DRONE_PAN, i), starts);
    glide(v.subHz, hz / 2, starts);
    glide(v.subVolume, volume * DRIVE * s.get(CHROMA_DRONE_SUB_AMOUNT), starts);
  }
  set_ = true;
}

void Drone::sound(int i, const float *const swing[TARGETS], float *left, float *right, Sample from, int n) {
  Voice &v = voices[static_cast<size_t>(i)];
  const float *instrument = rack.sound(i), *share = rack.oscillator(i);
  float hz[BLOCK], cents[BLOCK], cutoff[BLOCK], q[BLOCK], volume[BLOCK], pan[BLOCK], tone[BLOCK], bass[BLOCK], gate[BLOCK];
  v.hz.fill(hz, from, n); v.cents.fill(cents, from, n); v.cutoff.fill(cutoff, from, n); v.q.fill(q, from, n); v.volume.fill(volume, from, n); v.pan.fill(pan, from, n);
  // swing[CUTOFF] is held to the floor already.
  float *const moved[TARGETS] = {cutoff, pan, nullptr, cents, q};
  for (int which = 0; which < TARGETS; which++) if (moved[which] && swing[which]) for (int k = 0; k < n; k++) moved[which][k] += swing[which][k];
  float asked = 0, ratio = 1;
  for (int k = 0; k < n; k++) {
    if (cents[k] != asked) ratio = std::exp2((asked = cents[k]) / 1200);
    hz[k] = std::min(hz[k] * ratio, static_cast<float>(rate / 2));
  }
  v.osc.fill(tone, hz, n);
  v.subHz.fill(hz, from, n);
  v.sub.fill(bass, hz, n);
  v.subVolume.fill(hz, from, n);
  std::fill(gate, gate + n, 1.0f);
  v.gate.apply(gate, from, n);
  for (int k = 0; k < n; k++) {
    if (cutoff[k] != v.setHz || q[k] != v.setQ) v.filter.set(v.setHz = cutoff[k], v.setQ = q[k], rate);
    if (pan[k] != v.setPan) {
      const float x = (std::clamp(v.setPan = pan[k], -1.0f, 1.0f) + 1) * 0.78539816f;
      v.leftGain = std::cos(x); v.rightGain = std::sin(x);
    }
    const float y = v.filter.next(tone[k] * share[k] + instrument[k]) * volume[k] * gate[k], low = bass[k] * hz[k] * gate[k];
    left[k] += y * v.leftGain + low; right[k] += y * v.rightGain + low;
  }
}

void Drone::render(float *left, float *right, Sample from, int n, bool scanning, bool heard) {
  const int rings = 2 * shapers[0].delay() + BLOCK;
  float wave[BLOCK], depths[TARGETS][BLOCK], gain[BLOCK], hz[BLOCK], sides[2][BLOCK]{};
  const float *swing[TARGETS]{};
  lfoHz.fill(hz, from, n); aboveFloor.fill(gain, from, n);
  // As a browser's, the LFO waits where it was while nothing listens to it.
  if (std::any_of(std::begin(swings), std::end(swings), [](const Swing &s) { return s.on; })) lfo.fill(wave, hz, n);
  for (int which = 0; which < TARGETS; which++) {
    float *x = depths[which];
    swings[which].depth.fill(x, from, n);
    if (!swings[which].on) continue;
    for (int k = 0; k < n; k++) x[k] *= wave[k];
    if (which == CUTOFF) for (int k = 0; k < n; k++) x[k] = std::max(x[k], -gain[k]);
    swing[which] = x;
  }
  rack.voices(from, n);
  for (int i = 0; i < VOICES; i++) {
    Voice &v = voices[static_cast<size_t>(i)];
    if (!v.gate.over(static_cast<double>(from))) { sound(i, swing, sides[0], sides[1], from, n); ringing = rings; continue; }
    // Unheard, its waves and settings only move on.
    for (Glide *g : {&v.cutoff, &v.q, &v.volume, &v.pan, &v.subVolume, &v.cents}) g->fill(gain, from, n);
    v.hz.fill(hz, from, n);
    v.osc.skip(std::accumulate(hz, hz + n, 0.0) * std::exp2(gain[n - 1] / 1200));
    v.subHz.fill(hz, from, n);
    v.sub.skip(std::accumulate(hz, hz + n, 0.0));
  }
  shared.fill(gain, from, n);
  level.fill(hz, from, n);
  if (affected && heard) ringing = rings;
  if (ringing > 0) {
    ringing -= n;
    if (swing[VOLUME]) for (int k = 0; k < n; k++) gain[k] += swing[VOLUME][k];
    const Saturation bend(saturation);
    for (int side = 0; side < 2; side++) {
      for (int k = 0; k < n; k++) sides[side][k] *= gain[k];
    }
    if (heard) {
      effects.setSounding(scanning);
      effects.set(chosen, from);
      effects.render(sides[0], sides[1], from, n);
    }
    for (int side = 0; side < 2; side++) {
      float *x = sides[side];
      // A straight line at 0, through the same filters, so that leaving 0 does not click.
      if (saturation > 0) shapers[side].process(x, n, bend);
      else shapers[side].process(x, n, [](float y) { return std::clamp(y, -8.0f, 8.0f); });
      for (int k = 0; k < n; k++) x[k] *= hz[k];
    }
  }
  // The reverb is after the level, so that the tail follows it. In silence it rests.
  float tail[2][BLOCK]{};
  if (sends) for (int side = 0; side < 2; side++) std::copy(sides[side], sides[side] + n, tail[side]);
  room.render(tail[0], tail[1], tail[0], tail[1], n);
  rack.space(sides[0], sides[1], from, n); // the Rack's echo and room, or as it was
  send.fill(gain, from, n);
  for (int k = 0; k < n; k++) { left[k] += sides[0][k] + tail[0][k] * gain[k]; right[k] += sides[1][k] + tail[1][k] * gain[k]; }
}

} // namespace chroma
