#include "sequencer.hpp"
#include "pitch.hpp"

namespace chroma {
namespace {
constexpr double GLIDE = 0.05;  // s: how fast the level gets there
constexpr double BUDGET = 0.35; // BUS_BUDGET.sequencer
constexpr double CUTOFF = 2000, RESONANCE = 1, PAN = 0.3;
constexpr double LEAD = 0.05;   // s from the start to the first step
constexpr uint32_t DICE = 3;    // the seed; native-sequencer-check.mjs gives the web the same

double bpmOf(const Settings &s) { return s.get(s.on(CHROMA_SEQ_SYNCED) ? CHROMA_BPM : CHROMA_SEQ_BPM); }
int place(int voice, int step) { return voice * CHROMA_STEPS + step; }
} // namespace

Sequencer::Voice::Voice(double rate, int i, const Wave *wave) : osc(rate), nextWave(wave), envelope(rate) {
  osc.set(wave);
  filter.set(CUTOFF, RESONANCE, rate);
  const double x = ((i % 2 ? PAN : -PAN) + 1) * 0.7853981633974483;
  leftGain = static_cast<float>(std::cos(x)); rightGain = static_cast<float>(std::sin(x));
}

Sequencer::Sequencer(std::shared_ptr<const EffectShare> share) : rate(share->rate), waves(share->waves), rack(rate), effects(share), dice(DICE) {
  voices.reserve(VOICES);
  for (int i = 0; i < VOICES; i++) voices.emplace_back(rate, i, &waves->sine);
}

void Sequencer::set(const Settings &s, bool playing, std::optional<double> join, Sample clock, std::optional<Lead> lead) {
  const double now = static_cast<double>(clock);
  if (const double v = s.get(CHROMA_SEQ_VOLUME) * BUDGET; v != heardLevel) {
    if (heardLevel < 0) level.jump(v, now); else level.to(v, now, GLIDE * rate);
    heardLevel = v;
  }
  chosen = effectsOf(s);
  RackSection::Models models;
  for (int i = 0; i < VOICES; i++) models[static_cast<size_t>(i)] = heldModel(s.choice(CHROMA_SEQ_WAVE, i));
  rack.set(models, sectionDials(s, CHROMA_SEQ_RACK_TIMBRE), clock);

  const bool ran = runs, wasPlaying = played;
  played = playing;
  runs = playing && s.on(CHROMA_SEQ_ENABLED);
  due = false;
  changeCount = 0;
  if ((ran && !runs) || (wasPlaying && !playing)) {
    for (Voice &v : voices) v.envelope.stop(now);
    rack.release();
  }
  if (!runs) return;
  if (!ran) nextAt = s.on(CHROMA_SEQ_SYNCED) && join ? std::max(now, *join) : now + LEAD * rate; // it goes on from the step it was at
  if (lead) { nextAt = lead->at; last = (lead->step + STEPS - 1) % STEPS; }
  if (clock < wake()) return;

  due = true;
  at = nextAt;
  last = (last + 1) % STEPS;
  for (int i = 0; i < VOICES; i++)
    if (s.on(CHROMA_SEQ_STEP_ON, place(i, last)) && roll() < s.get(CHROMA_SEQ_STEP_CHANCE, place(i, last))) play(s, i, last, at);
  if (s.on(CHROMA_SEQ_GENERATIVE)) mutate(s, last);
  // Swing: even steps longer, odd ones shorter.
  const double swing = std::min(0.9, s.get(CHROMA_SEQ_SWING));
  nextAt += 60 * rate / (bpmOf(s) * 4) * (last % 2 ? 1 - swing : 1 + swing);
}

void Sequencer::play(const Settings &s, int i, int step, double when) {
  Voice &v = voices[static_cast<size_t>(i)];
  const int k = place(i, step);
  double hz = 440 * std::pow(2, (s.get(CHROMA_SEQ_STEP_NOTE, k) - 69) / 12);
  if (s.on(CHROMA_SEQ_LINKED)) hz = quantize(hz, SCALES[s.choice(CHROMA_SCALE)], s.choice(CHROMA_ROOT_NOTE));
  const double volume = s.get(CHROMA_SEQ_STEP_VOLUME, k), length = 60 / (bpmOf(s) * 4) * s.get(CHROMA_SEQ_STEP_LENGTH, k);
  // 'auto' is a square for the fourth, a sine for the others. A Rack voice leaves the oscillator as it is.
  if (const int wave = s.choice(CHROMA_SEQ_WAVE, i); wave < FIRST_RACK_WAVE) v.nextWave = wave ? waves->pick(wave, i, VOICES, 0) : i == 3 ? &waves->square : &waves->sine;
  v.nextHz = static_cast<float>(std::min(hz, rate / 2));
  v.turns = static_cast<Sample>(std::ceil(when - 1e-6)); // a step may be half a sample from now
  v.envelope.play(when, volume * s.get(CHROMA_SEQ_VOICE_VOLUME, i), length, {s.get(CHROMA_SEQ_ATTACK, i), s.get(CHROMA_SEQ_DECAY, i), s.get(CHROMA_SEQ_SUSTAIN, i), s.get(CHROMA_SEQ_RELEASE, i)});
  rack.step(i, when, hz, volume, length);
}

/// mutateStep: a step is turned on or off, moved by two semitones, or made longer or shorter.
void Sequencer::mutate(const Settings &s, int step) {
  const double chance = s.get(CHROMA_SEQ_MUTATION_RATE);
  for (int i = 0; i < VOICES; i++) {
    if (roll() >= chance) continue;
    const double r = roll();
    const int k = place(i, step), id = r < 0.4 ? CHROMA_SEQ_STEP_ON : r < 0.7 ? CHROMA_SEQ_STEP_NOTE : CHROMA_SEQ_STEP_LENGTH;
    const double was = s.get(id, k);
    const double to = r < 0.4 ? (was >= 0.5 ? 0 : 1) : r < 0.7 ? std::clamp(was + (roll() > 0.5 ? 2 : -2), 24.0, 108.0) : roll() * 0.9 + 0.1;
    changed[changeCount++] = {id, k, was, to};
  }
}

void Sequencer::render(float *left, float *right, Sample from, int n, bool scanning, bool heard) {
  float hz[BLOCK], tone[BLOCK], gain[BLOCK], sides[2][BLOCK]{};
  rack.voices(from, n);
  // Its oscillators and filters run on between notes, as a browser's do. Moved on in one go
  // instead, their phase would hang by a rounding on how long the buffers are.
  for (int i = 0; i < VOICES; i++) {
    Voice &v = voices[static_cast<size_t>(i)];
    const float *instrument = rack.sound(i), *share = rack.oscillator(i);
    const int before = static_cast<int>(std::clamp<Sample>(v.turns - from, 0, n));
    std::fill(hz, hz + before, v.hz);
    v.osc.fill(tone, hz, before);
    if (before < n) v.turn();
    std::fill(hz + before, hz + n, v.hz);
    v.osc.fill(tone + before, hz + before, n - before);
    v.envelope.fill(gain, from, n);
    for (int k = 0; k < n; k++) {
      const float y = (v.filter.next(tone[k]) * share[k] + instrument[k]) * gain[k];
      sides[0][k] += y * v.leftGain; sides[1][k] += y * v.rightGain;
    }
  }
  level.fill(gain, from, n);
  for (auto &side : sides) for (int k = 0; k < n; k++) side[k] *= gain[k];
  if (heard) {
    effects.setSounding(scanning);
    effects.set(chosen, from);
    effects.render(sides[0], sides[1], from, n);
  }
  rack.space(sides[0], sides[1], from, n);
  for (int k = 0; k < n; k++) { left[k] += sides[0][k]; right[k] += sides[1][k]; }
}

} // namespace chroma
