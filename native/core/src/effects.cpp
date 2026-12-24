// The effects: src/audio/effectNodes.ts for what each is made of, src/audio/effectSettings.ts
// for what its sliders do. `aim` gives the sliders' places, `render` makes the sound.
// `npm run check:native-effects` compares them with those two files as they run in Chromium.
#include "effects.hpp"
#include "compressor.hpp"
#include "effect_parts.hpp"
#include "effect_reverb.hpp"
#include "noise.hpp"
#include <initializer_list>

namespace chroma {

class Effect {
public:
  virtual ~Effect() = default;
  /// Forgets all it heard.
  virtual void clear() = 0;
  /// `s` are its sliders, in the order of SLIDER_TABLE.
  virtual void aim(const double *s, const Aim &to) = 0;
  virtual void render(Sound &x, Sample from, int n, bool sounding) = 0;
};

namespace {

struct Listed { const char *name; EffectSlider sliders[SLIDERS]; };
// The order of the effects is that of their numbers, which saved songs hold.
constexpr Listed EFFECT_TABLE[EFFECT_SLOTS][EFFECTS] = {
  {{"none", {}},
   {"drive", {{"drive", 0.5}, {"tone", 0.7}, {"mix", 1}}},
   {"sweeten", {{"compression", 0.5}, {"warmth", 0.3}, {"bass", 0.4}}},
   {"fuzz", {{"fuzz", 0.5}, {"tone", 0.6}, {"mix", 0.8}}},
   {"howl", {{"drive", 0.5}, {"frequency", 0.5}, {"resonance", 0.5}}},
   {"swell", {{"attack", 0.5}, {"sustain", 0.7}}},
   {"crush", {{"bitDepth", 0.5}, {"saturation", 0.3}, {"mix", 0.8}}}},
  {{"none", {}},
   {"doubler", {{"delay", 0.5}, {"mix", 0.5}, {"detune", 0.3}}},
   {"vibrato", {{"rate", 0.5}, {"depth", 0.5}}},
   {"phaser", {{"rate", 0.5}, {"depth", 0.5}, {"feedback", 0.4}}},
   {"tremolo", {{"rate", 0.5}, {"depth", 0.5}}},
   {"pitch", {{"shift", 0.5}, {"mix", 0.5}}},
   {"vortex", {{"rate", 0.5}, {"depth", 0.5}, {"feedback", 0.5}}}},
  {{"none", {}},
   {"cascade", {{"time", 0.5}, {"feedback", 0.5}, {"tone", 0.6}}},
   {"reels", {{"time", 0.5}, {"feedback", 0.5}, {"wow", 0.4}, {"tone", 0.6}}},
   {"space", {{"size", 0.5}, {"decay", 0.5}, {"brightness", 0.5}, {"mix", 0.5}, {"predelay", 0.3}}},
   {"collage", {{"density", 0.5}, {"spread", 0.5}, {"mix", 0.5}}},
   {"reverse", {{"time", 0.5}, {"mix", 0.5}}},
   {"echo", {{"time", 0.5}, {"feedback", 0.5}, {"tone", 0.6}, {"modulation", 0.3}}}},
  {{"none", {}},
   {"filter", {{"cutoff", 0.08}, {"resonance", 0.3}, {"mode", 0}}},
   {"squash", {{"threshold", 0.5}, {"ratio", 0.5}, {"attack", 0.3}, {"release", 0.5}}},
   {"cassette", {{"bandwidth", 0.5}, {"noise", 0.3}, {"wow", 0.3}}},
   {"broken", {{"bitDepth", 0.5}, {"mix", 0.8}}},
   {"interference", {{"frequency", 0.5}, {"amount", 0.3}}},
   {"radio", {{"bandwidth", 0.5}, {"noise", 0.3}, {"crunch", 0.4}}}},
};

/// What the effects are made with. The chain keeps it all.
struct Made { double rate; const Waves &waves; const std::vector<float> &noise; Reverb &reverb; };

constexpr int SPACE = 3, REVERSE = 5; // in EFFECT_TABLE
constexpr float WHOLE = 1;
float steps(double v) { return static_cast<float>(std::floor(v)); }

/// The clean sound and the effect's, each at its own level.
struct Mix {
  Glide dry, wet;
  void aim(double mix, const Aim &to) { to(dry, 1 - mix); to(wet, mix); }
  /// `x` is the clean sound, and becomes both.
  void process(Sound &x, Sound &made, Sample from, int n) { scale(x, dry, from, n); scale(made, wet, from, n); add(x, made, n); }
};

// ---------- Character ----------

/// Drive and Fuzz: gain, a tanh curve, a tone filter, and a mix with the clean sound.
class Distortion : public Effect {
public:
  Distortion(const Made &m, bool isFuzz) : fuzz(isFuzz), curve(4), tone(m.rate, Filter::LOWPASS, 350, isFuzz ? 1 : 0.7), clean(curve.delay()) {}
  void clear() override { curve.clear(); tone.clear(); clean.clear(); }
  void aim(const double *s, const Aim &to) override {
    to(push, 1 + s[0] * (fuzz ? 3 : 5));
    curve.curve.amount = static_cast<float>(fuzz ? 5 + s[0] * 25 : 2 + s[0] * 8);
    to(tone.hz, 1000 + s[1] * (fuzz ? 9000 : 10000));
    to(level, fuzz ? 0.5 / (1 + s[0]) : 0.7 / (1 + s[0] * 2));
    mix.aim(s[2], to);
  }
  void render(Sound &x, Sample from, int n, bool) override {
    Sound y = x;
    scale(y, push, from, n); curve.process(y, n); tone.process(y, from, n); scale(y, level, from, n);
    clean.process(x, n);
    mix.process(x, y, from, n);
  }
private:
  bool fuzz;
  Shaper<Tanh> curve;
  Filter tone;
  InStep clean;
  Glide push, level;
  Mix mix;
};

/// A compressor whose settings glide. They are read once a block, as Web Audio's are.
class Squeeze {
public:
  Glide threshold, ratio, attack, release;
  Squeeze(double rate, double k) : knee(k), comp(rate) {}
  void clear() { comp.clear(); set = false; }
  void process(Sound &x, Sample from, int n) {
    float t[BLOCK], r[BLOCK], a[BLOCK], l[BLOCK];
    threshold.fill(t, from, n); ratio.fill(r, from, n); attack.fill(a, from, n); release.fill(l, from, n);
    if (!set || from % BLOCK == 0) {
      const Compressor::Settings s{t[0], knee, r[0], a[0], l[0]};
      if (!set || s.thresholdDb != held.thresholdDb || s.ratio != held.ratio || s.attack != held.attack || s.release != held.release) comp.set(held = s);
      set = true;
    }
    comp.process(x[0], x[1], n);
  }
private:
  double knee;
  Compressor comp;
  Compressor::Settings held{};
  bool set = false;
};

/// Gentle compression, more bass, and warmth.
class Sweeten : public Effect {
public:
  explicit Sweeten(const Made &m) : comp(m.rate, 20), bass(m.rate, Filter::LOWSHELF, 250), warm(4) { comp.attack = Glide(0.003); comp.release = Glide(0.15); }
  void clear() override { comp.clear(); bass.clear(); warm.clear(); }
  void aim(const double *s, const Aim &to) override {
    to(comp.threshold, -10 - s[0] * 20);
    to(comp.ratio, 1.5 + s[0] * 3);
    to(shelf, s[2] * 8);
    warm.curve.amount = static_cast<float>(1 + s[1] * 4);
  }
  void render(Sound &x, Sample from, int n, bool) override {
    float g[BLOCK];
    comp.process(x, from, n);
    shelf.fill(g, from, n);
    if (g[0] != bass.gain) { bass.gain = g[0]; bass.again(); }
    bass.process(x, from, n);
    warm.process(x, n);
    scale(x, 0.85f, n);
  }
private:
  Squeeze comp;
  Glide shelf; // dB
  Filter bass;
  Shaper<Tanh> warm;
};

/// Fuzz into a filter that rings.
class Howl : public Effect {
public:
  explicit Howl(const Made &m) : curve(4), ring(m.rate, Filter::LOWPASS) {}
  void clear() override { curve.clear(); ring.clear(); }
  void aim(const double *s, const Aim &to) override {
    curve.curve.amount = static_cast<float>(3 + s[0] * 12);
    to(ring.hz, 400 + s[1] * 2500);
    to(ring.q, 2 + s[2] * 10);
    to(level, 0.4 / (1 + s[2] * 0.5));
  }
  void render(Sound &x, Sample from, int n, bool) override { curve.process(x, n); ring.process(x, from, n); scale(x, level, from, n); }
private:
  Shaper<Tanh> curve;
  Filter ring;
  Glide level;
};

/// Rises while a voice sounds, which it looks for every tenth of a second, at the next whole block.
class Swell : public Effect {
public:
  explicit Swell(const Made &m) : rate(m.rate) {}
  void clear() override { level = Glide(0); until = every(); }
  void aim(const double *s, const Aim &) override { attack = s[0]; sustain = s[1]; }
  void render(Sound &x, Sample from, int n, bool sounding) override {
    float g[BLOCK];
    if (until <= 0 && from % BLOCK == 0) {
      const auto at = static_cast<double>(from);
      if (sounding) level.to(sustain, at, (0.5 + (1 - attack) * 2) * rate); else level.to(0, at, 0.1 * rate);
      until += every();
    }
    until -= n;
    level.fill(g, from, n);
    for (int c = 0; c < 2; c++) for (int k = 0; k < n; k++) x[c][k] *= g[k];
  }
private:
  double rate, attack = 0, sustain = 0;
  Glide level;
  int until = 0;
  int every() const { return static_cast<int>(0.1 * rate); }
};

/// A little saturation for warmth, then steps.
class Crush : public Effect {
public:
  explicit Crush(const Made &) : warm(2), grid(2), clean(warm.delay() + grid.delay()) { warm.curve.under = 1.0f / Steps::POINTS; }
  void clear() override { warm.clear(); grid.clear(); clean.clear(); }
  void aim(const double *s, const Aim &to) override {
    warm.curve.amount = static_cast<float>(1 + s[1] * 5);
    grid.curve = {steps(3 + (1 - s[0]) * 8), WHOLE};
    mix.aim(s[2], to);
  }
  void render(Sound &x, Sample from, int n, bool) override {
    Sound y = x;
    warm.process(y, n); grid.process(y, n); scale(y, 0.7f, n);
    clean.process(x, n);
    mix.process(x, y, from, n);
  }
private:
  Shaper<Tanh> warm;
  Shaper<Steps> grid;
  InStep clean;
  Mix mix;
};

// ---------- Movement ----------

/// How deep a sine of `hz` has to move a delay, in seconds, to bend the pitch by `cents`.
double swing(double cents, double hz) { return cents / (1200 / std::log(2.0) * 2 * 3.141592653589793 * hz); }

/// A delay whose time slow waves move, which bends the pitch.
struct Bent {
  DelayLine line;
  Glide time;
  Bent(double rate, double seconds, double start = 0) : line(rate, seconds), time(start) {}
  /// `x` goes in, and what comes out is added to `out`.
  void process(const Sound &x, Sound &out, std::initializer_list<Lfo *> waves, Sample from, int n) {
    float t[BLOCK], one[BLOCK];
    time.fill(t, from, n);
    for (Lfo *w : waves) w->add(t, from, n);
    std::fill(one, one + n, 1.0f);
    line.write(x, n);
    line.read(out, t, one, n);
  }
};

/// A second take beside the first: later, and never quite at its pitch.
class DoubleTake : public Effect {
public:
  explicit DoubleTake(const Made &m) : late(m.rate, 0.06), drift(m.rate, &m.waves.sine) {}
  void clear() override { late.line.clear(); drift.clear(); }
  void aim(const double *s, const Aim &to) override {
    to(late.time, 0.01 + s[0] * 0.04);
    mix.aim(s[1], to);
    to(drift.hz, 0.6);
    to(drift.depth, swing(s[2] * 25, 0.6)); // cents at the most
  }
  void render(Sound &x, Sample from, int n, bool) override { Sound y; late.process(x, y, {&drift}, from, n); mix.process(x, y, from, n); }
private:
  Bent late;
  Lfo drift;
  Mix mix;
};

class Vibrato : public Effect {
public:
  explicit Vibrato(const Made &m) : late(m.rate, 0.02, 0.005), wave(m.rate, &m.waves.sine) {}
  void clear() override { late.line.clear(); wave.clear(); }
  void aim(const double *s, const Aim &to) override { to(wave.hz, 1 + s[0] * 6); to(wave.depth, 0.001 + s[1] * 0.004); }
  void render(Sound &x, Sample from, int n, bool) override { Sound y; late.process(x, y, {&wave}, from, n); x = y; }
private:
  Bent late;
  Lfo wave;
};

/// Eight stages, fed back, beside the clean sound.
class Phaser : public Effect {
public:
  explicit Phaser(const Made &m) : stages(m.rate, Filter::ALLPASS, 350, 1, 8), wave(m.rate, &m.waves.sine) {}
  void clear() override { stages.clear(); wave.clear(); back.clear(); }
  void aim(const double *s, const Aim &to) override {
    to(q, 0.5 + s[1] * 2);
    to(wave.hz, 0.1 + s[0] * 1.5);
    to(wave.depth, 800 + s[1] * 2000);
    to(feedback, s[2] * 0.5);
  }
  void render(Sound &x, Sample from, int n, bool) override {
    float hz[BLOCK], Q[BLOCK];
    std::fill(hz, hz + n, 350.0f);
    wave.add(hz, from, n);
    q.fill(Q, from, n);
    Sound y = x;
    back.take(y, n);
    stages.process(y, hz, Q, from, n);
    add(x, y, n);
    scale(x, 0.5f, n);
    scale(y, feedback, from, n);
    back.give(y, n);
  }
private:
  Filter stages;
  Lfo wave;
  Glide q, feedback;
  Return back;
};

class Tremolo : public Effect {
public:
  explicit Tremolo(const Made &m) : wave(m.rate, &m.waves.sine) {}
  void clear() override { wave.clear(); }
  void aim(const double *s, const Aim &to) override { to(wave.hz, 1 + s[0] * 10); to(wave.depth, s[1] * 0.8); to(level, 2 - s[1] * 0.8); }
  void render(Sound &x, Sample from, int n, bool) override {
    float g[BLOCK];
    level.fill(g, from, n);
    wave.add(g, from, n);
    for (int c = 0; c < 2; c++) for (int k = 0; k < n; k++) x[c][k] *= g[k];
  }
private:
  Lfo wave;
  Glide level;
};

/// A delay that runs away and jumps back.
class Shift : public Effect {
public:
  explicit Shift(const Made &m) : late(m.rate, 0.02), wave(m.rate, &m.waves.sawtooth) {}
  void clear() override { late.line.clear(); wave.clear(); }
  void aim(const double *s, const Aim &to) override { to(wave.hz, 5 + s[0] * 40); to(wave.depth, 0.005 + s[0] * 0.005); mix.aim(s[1], to); }
  void render(Sound &x, Sample from, int n, bool) override { Sound y; late.process(x, y, {&wave}, from, n); mix.process(x, y, from, n); }
private:
  Bent late;
  Lfo wave;
  Mix mix;
};

/// A flanger with a lowpass in the feedback, so that it doesn't build up.
class Vortex : public Effect {
public:
  explicit Vortex(const Made &m) : late(m.rate, 0.02, 0.003), soften(m.rate, Filter::LOWPASS, 4000), wave(m.rate, &m.waves.sine) {}
  void clear() override { late.line.clear(); soften.clear(); wave.clear(); back.clear(); }
  void aim(const double *s, const Aim &to) override { to(feedback, 0.3 + s[2] * 0.45); to(wave.hz, 0.08 + s[0] * 0.4); to(wave.depth, 0.001 + s[1] * 0.004); }
  void render(Sound &x, Sample from, int n, bool) override {
    Sound in = x, y;
    back.take(in, n);
    late.process(in, y, {&wave}, from, n);
    scale(x, 0.6f, n);
    for (int c = 0; c < 2; c++) for (int k = 0; k < n; k++) x[c][k] += 0.4f * y[c][k];
    soften.process(y, from, n);
    scale(y, feedback, from, n);
    back.give(y, n);
  }
private:
  Bent late;
  Filter soften;
  Lfo wave;
  Glide feedback;
  Return back;
};

// ---------- Diffusion ----------

/// Cascade, Reels and Echo: a delay fed back through filters. Reels has a curve in the loop
/// and two waves on its time, for wow and flutter; Echo has one, for a drift in pitch.
class Echoes : public Effect {
public:
  enum Kind { CASCADE, REELS, ECHO };
  Echoes(const Made &m, Kind k) : kind(k), late(m.rate, k == REELS ? 0.52 : k == CASCADE ? 0.82 : 0.97), low(m.rate, Filter::LOWPASS), high(m.rate, Filter::HIGHPASS, k == REELS ? 100 : 120), tape(2), slow(m.rate, &m.waves.sine), fast(m.rate, &m.waves.sine) {}
  void clear() override { late.line.clear(); low.clear(); high.clear(); tape.clear(); slow.clear(); fast.clear(); back.clear(); }
  void aim(const double *s, const Aim &to) override {
    const double time = s[0], fed = s[1];
    if (kind == CASCADE) {
      const double tone = s[2];
      to(late.time, 0.2 + time * 0.6); to(feedback, 0.25 + fed * 0.45); to(low.hz, 5000 - tone * 2000); to(high.hz, 80 + tone * 100);
    } else if (kind == REELS) {
      const double wow = s[2], tone = s[3];
      to(late.time, 0.15 + time * 0.35); to(feedback, 0.3 + fed * 0.4); to(low.hz, 3500 - tone * 1500);
      tape.curve.amount = static_cast<float>(1.5 + tone * 2);
      to(slow.hz, 0.4 + wow * 1.2); to(slow.depth, 0.001 + wow * 0.003);
      to(fast.hz, 4 + wow * 3); to(fast.depth, 0.0002 + wow * 0.0003);
    } else {
      const double tone = s[2], drift = s[3];
      to(late.time, 0.15 + time * 0.8); to(feedback, 0.3 + fed * 0.45); to(low.hz, 4000 - tone * 1500);
      to(slow.hz, 0.1 + drift * 0.4); to(slow.depth, 0.002 + drift * 0.004);
    }
  }
  void render(Sound &x, Sample from, int n, bool) override {
    Sound in = x, y;
    back.take(in, n);
    if (kind == CASCADE) late.process(in, y, {}, from, n);
    else if (kind == ECHO) late.process(in, y, {&slow}, from, n);
    else late.process(in, y, {&slow, &fast}, from, n);
    const float dry = kind == CASCADE ? 0.7f : 0.65f;
    for (int c = 0; c < 2; c++) for (int k = 0; k < n; k++) x[c][k] = dry * x[c][k] + 0.5f * y[c][k];
    low.process(y, from, n);
    high.process(y, from, n);
    if (kind == REELS) tape.process(y, n);
    scale(y, feedback, from, n);
    back.give(y, n);
  }
private:
  Kind kind;
  Bent late;
  Filter low, high;
  Shaper<Tanh> tape;
  Lfo slow, fast;
  Glide feedback;
  Return back;
};

/// Five echoes at Fibonacci times, and five more between them as Density goes past half.
class Collage : public Effect {
public:
  explicit Collage(const Made &m) : line(m.rate, 1.6) {}
  void clear() override { line.clear(); }
  void aim(const double *s, const Aim &to) override {
    // They come in one after another at the same power together, so Density changes how thick
    // the echoes are and not how loud.
    static constexpr double TIMES[ECHOES] = {0.089, 0.144, 0.233, 0.377, 0.610, 0.113, 0.183, 0.296, 0.480, 0.776};
    double levels[ECHOES], five = 0, power = 0;
    for (int i = 0; i < ECHOES; i++) {
      const double level = i < 5 ? 1 / (i + 1.0) : 1 / (i - 5 + 1.5);
      if (i < 5) five += level * level;
      levels[i] = level * (i == 0 ? 1 : std::clamp(i < 5 ? s[0] * 8 - (i - 1) : (s[0] - 0.5) * 10 - (i - 5), 0.0, 1.0));
      power += levels[i] * levels[i];
    }
    for (int i = 0; i < ECHOES; i++) { to(taps[i].time, TIMES[i] * (0.5 + s[1] * 1.5)); to(taps[i].level, 0.25 * s[2] * levels[i] * std::sqrt(five / power)); }
  }
  void render(Sound &x, Sample from, int n, bool) override {
    float t[BLOCK], g[BLOCK];
    line.write(x, n);
    scale(x, 0.6f, n);
    for (Tap &tap : taps) {
      const bool silent = tap.level.still() && tap.level.now() == 0;
      tap.time.fill(t, from, n);
      tap.level.fill(g, from, n);
      if (!silent) line.read(x, t, g, n);
    }
  }
private:
  static constexpr int ECHOES = 10;
  struct Tap { Glide time, level; } taps[ECHOES];
  DelayLine line;
};

/// The highpass keeps the low end out of the reverb.
class Space : public Effect {
public:
  static Recipe recipe(const double *s) { return {1, 2 + s[0] * 6, 1.5 - s[1] * 0.7, 0.4 + (1 - s[2]) * 0.3}; }
  explicit Space(const Made &m) : reverb(m.reverb), before(m.rate, 0.1), high(m.rate, Filter::HIGHPASS) {}
  void clear() override { before.line.clear(); high.clear(); }
  void aim(const double *s, const Aim &to) override {
    if (to.first) reverb.start(recipe(s)); else reverb.change(recipe(s));
    to(before.time, 0.03 + s[4] * 0.05); to(high.hz, 150 + s[0] * 100); to(mix.dry, 1 - s[3] * 0.4); to(mix.wet, 0.3 + s[3] * 0.5);
  }
  void render(Sound &x, Sample from, int n, bool) override {
    Sound in = x, late, y;
    reverb.look(from);
    high.process(in, from, n);
    before.process(in, late, {}, from, n);
    reverb.render(late, y, from, n);
    mix.process(x, y, from, n);
  }
private:
  Reverb &reverb;
  Bent before;
  Filter high;
  Mix mix;
};

/// A reverb that swells instead of dying away.
class Reverse : public Effect {
public:
  static Recipe recipe(const double *s) { return {2, 0.5 + s[0] * 2, 0, 0}; }
  explicit Reverse(const Made &m) : reverb(m.reverb) {}
  void clear() override {}
  void aim(const double *s, const Aim &to) override {
    if (to.first) reverb.start(recipe(s)); else reverb.change(recipe(s));
    to(mix.dry, 1 - s[1] * 0.4); to(mix.wet, 0.3 + s[1] * 0.4);
  }
  void render(Sound &x, Sample from, int n, bool) override { Sound y; reverb.look(from); reverb.render(x, y, from, n); mix.process(x, y, from, n); }
private:
  Reverb &reverb;
  Mix mix;
};

// ---------- Texture ----------

class Tone : public Effect {
public:
  explicit Tone(const Made &m) : filter(m.rate, Filter::LOWPASS) {}
  void clear() override { filter.clear(); }
  void aim(const double *s, const Aim &to) override {
    filter.setKind(s[2] < 0.33 ? Filter::LOWPASS : s[2] < 0.66 ? Filter::BANDPASS : Filter::HIGHPASS);
    to(filter.hz, s[0] < 0.5 ? 200 + s[0] * 4000 : 2200 + (s[0] - 0.5) * 4600);
    to(filter.q, 1 + s[1] * 4);
  }
  void render(Sound &x, Sample from, int n, bool) override { filter.process(x, from, n); }
private:
  Filter filter;
};

/// Heavy compression and a little saturation.
class Squash : public Effect {
public:
  explicit Squash(const Made &m) : comp(m.rate, 10), warm(2) {}
  void clear() override { comp.clear(); warm.clear(); }
  void aim(const double *s, const Aim &to) override {
    to(comp.threshold, -30 - s[0] * 20); to(comp.ratio, 4 + s[1] * 12); to(comp.attack, 0.001 + s[2] * 0.01); to(comp.release, 0.05 + s[3] * 0.15);
    warm.curve.amount = static_cast<float>(1 + s[0] * 4);
  }
  void render(Sound &x, Sample from, int n, bool) override { comp.process(x, from, n); warm.process(x, n); scale(x, 0.8f, n); }
private:
  Squeeze comp;
  Shaper<Tanh> warm;
};

/// Hiss from the shared noise, from its beginning and round again.
class Hiss {
public:
  explicit Hiss(const std::vector<float> &n) : noise(n) {}
  void clear() { at = 0; }
  void fill(Sound &x, int n) { for (int k = 0; k < n; k++) { x[0][k] = x[1][k] = noise[at]; at = at + 1 == noise.size() ? 0 : at + 1; } }
private:
  const std::vector<float> &noise;
  size_t at = 0;
};

/// Tape: less bass and treble, hiss, and a motor that does not turn evenly.
class Cassette : public Effect {
public:
  explicit Cassette(const Made &m) : low(m.rate, Filter::LOWPASS), high(m.rate, Filter::HIGHPASS), bright(m.rate, Filter::HIGHPASS, 4000), tape(m.rate, 0.02), wow(m.rate, &m.waves.sine), flutter(m.rate, &m.waves.sine), hiss(m.noise) {}
  void clear() override { low.clear(); high.clear(); bright.clear(); tape.line.clear(); wow.clear(); flutter.clear(); hiss.clear(); }
  void aim(const double *s, const Aim &to) override {
    to(low.hz, 6000 - s[0] * 3000); to(high.hz, 60 + s[0] * 100); to(level, 0.008 * s[1]);
    to(tape.time, 0.005);
    to(wow.hz, 0.7); to(wow.depth, swing(s[2] * 30, 0.7)); // cents at the most
    to(flutter.hz, 6.3); to(flutter.depth, swing(s[2] * 5, 6.3));
  }
  void render(Sound &x, Sample from, int n, bool) override {
    Sound y;
    hiss.fill(y, n); bright.process(y, from, n); scale(y, level, from, n);
    high.process(x, from, n); low.process(x, from, n);
    tape.process(x, y, {&wow, &flutter}, from, n);
    x = y;
  }
private:
  Filter low, high, bright;
  Bent tape;
  Lfo wow, flutter;
  Hiss hiss;
  Glide level;
};

/// Steps. The mix is inside the curve, which needs no clean sound beside it.
class Broken : public Effect {
public:
  explicit Broken(const Made &) : grid(2) {}
  void clear() override { grid.clear(); }
  void aim(const double *s, const Aim &to) override { grid.curve = {steps(3 + (1 - s[0]) * 12), static_cast<float>(s[1])}; to(level, 1 - s[1] * 0.2); }
  void render(Sound &x, Sample from, int n, bool) override { grid.process(x, n); scale(x, level, from, n); }
private:
  Shaper<Steps> grid;
  Glide level;
};

/// The sound as it is, with static beside it.
class Interference : public Effect {
public:
  explicit Interference(const Made &m) : band(m.rate, Filter::BANDPASS), hiss(m.noise) {}
  void clear() override { band.clear(); hiss.clear(); }
  void aim(const double *s, const Aim &to) override { to(level, 0.03 * s[1]); to(band.hz, 2000 + s[0] * 2000); }
  void render(Sound &x, Sample from, int n, bool) override { Sound y; hiss.fill(y, n); band.process(y, from, n); scale(y, level, from, n); add(x, y, n); }
private:
  Filter band;
  Hiss hiss;
  Glide level;
};

/// AM radio: a narrow band, steps, and noise.
class Radio : public Effect {
public:
  explicit Radio(const Made &m) : band(m.rate, Filter::BANDPASS), grid(2), hiss(m.noise) {}
  void clear() override { band.clear(); grid.clear(); hiss.clear(); }
  void aim(const double *s, const Aim &to) override {
    to(band.hz, 800 + s[0] * 2000); to(band.q, 2 + s[0] * 3); to(hum, 0.015 * s[1]);
    grid.curve = {steps(4 + (1 - s[2]) * 12), WHOLE};
  }
  void render(Sound &x, Sample from, int n, bool) override {
    Sound y;
    hiss.fill(y, n); scale(y, hum, from, n);
    band.process(x, from, n); grid.process(x, n); scale(x, 0.75f, n);
    add(x, y, n);
  }
private:
  Filter band;
  Shaper<Steps> grid;
  Hiss hiss;
  Glide hum;
};

/// In the order of EFFECT_TABLE.
std::unique_ptr<Effect> make(int slot, int effect, const Made &m) {
  switch (slot * EFFECTS + effect) {
    case CHARACTER * EFFECTS + 1: return std::make_unique<Distortion>(m, false);
    case CHARACTER * EFFECTS + 2: return std::make_unique<Sweeten>(m);
    case CHARACTER * EFFECTS + 3: return std::make_unique<Distortion>(m, true);
    case CHARACTER * EFFECTS + 4: return std::make_unique<Howl>(m);
    case CHARACTER * EFFECTS + 5: return std::make_unique<Swell>(m);
    case CHARACTER * EFFECTS + 6: return std::make_unique<Crush>(m);
    case MOVEMENT * EFFECTS + 1: return std::make_unique<DoubleTake>(m);
    case MOVEMENT * EFFECTS + 2: return std::make_unique<Vibrato>(m);
    case MOVEMENT * EFFECTS + 3: return std::make_unique<Phaser>(m);
    case MOVEMENT * EFFECTS + 4: return std::make_unique<Tremolo>(m);
    case MOVEMENT * EFFECTS + 5: return std::make_unique<Shift>(m);
    case MOVEMENT * EFFECTS + 6: return std::make_unique<Vortex>(m);
    case DIFFUSION * EFFECTS + 1: return std::make_unique<Echoes>(m, Echoes::CASCADE);
    case DIFFUSION * EFFECTS + 2: return std::make_unique<Echoes>(m, Echoes::REELS);
    case DIFFUSION * EFFECTS + SPACE: return std::make_unique<Space>(m);
    case DIFFUSION * EFFECTS + 4: return std::make_unique<Collage>(m);
    case DIFFUSION * EFFECTS + REVERSE: return std::make_unique<Reverse>(m);
    case DIFFUSION * EFFECTS + 6: return std::make_unique<Echoes>(m, Echoes::ECHO);
    case TEXTURE * EFFECTS + 1: return std::make_unique<Tone>(m);
    case TEXTURE * EFFECTS + 2: return std::make_unique<Squash>(m);
    case TEXTURE * EFFECTS + 3: return std::make_unique<Cassette>(m);
    case TEXTURE * EFFECTS + 4: return std::make_unique<Broken>(m);
    case TEXTURE * EFFECTS + 5: return std::make_unique<Interference>(m);
    case TEXTURE * EFFECTS + 6: return std::make_unique<Radio>(m);
    default: return nullptr;
  }
}
bool listed(int slot, int effect) { return slot >= 0 && slot < EFFECT_SLOTS && effect >= 0 && effect < EFFECTS; }
} // namespace

const char *effectName(int slot, int effect) { return listed(slot, effect) ? EFFECT_TABLE[slot][effect].name : nullptr; }
const EffectSlider *effectSlider(int slot, int effect, int nth) {
  if (!listed(slot, effect) || nth < 0 || nth >= SLIDERS) return nullptr;
  const EffectSlider &s = EFFECT_TABLE[slot][effect].sliders[nth];
  return s.key ? &s : nullptr;
}

EffectShare::EffectShare(double r, std::shared_ptr<const Waves> w, bool thread) : rate(r), waves(std::move(w)), noise(static_cast<size_t>(r * 2)), workshop(thread ? std::make_shared<Workshop>() : nullptr) {
  Noise white(1);
  for (float &x : noise) x = static_cast<float>(white.next());
}

EffectChain::EffectChain(std::shared_ptr<const EffectShare> s) : share(std::move(s)), rate(share->rate), reverb(std::make_unique<Reverb>(rate, share->workshop)) {
  const Made m{rate, *share->waves, share->noise, *reverb};
  for (int k = 0; k < EFFECT_SLOTS; k++) for (int e = 1; e < EFFECTS; e++) slots[k].effects[e] = make(k, e, m);
}
void EffectChain::prepare(const EffectSettings &settings) {
  const EffectSettings::Slot &s = settings.slots[DIFFUSION];
  if (s.effect == SPACE) reverb->prepare(Space::recipe(s.sliders));
  if (s.effect == REVERSE) reverb->prepare(Reverse::recipe(s.sliders));
}
EffectChain::~EffectChain() = default;

void EffectChain::renew() { for (Slot &s : slots) s.fresh = true; }

void EffectChain::set(const EffectSettings &next, Sample now) {
  for (int k = 0; k < EFFECT_SLOTS; k++) {
    Slot &s = slots[k];
    const EffectSettings::Slot &to = next.slots[k];
    const bool first = s.fresh || s.now.effect != to.effect;
    if (!first && s.now == to) continue; // another slot's change
    s.now = to;
    s.fresh = false;
    Effect *effect = s.effects[to.effect].get();
    if (!effect) continue;
    if (first) effect->clear();
    effect->aim(to.sliders, {first, static_cast<double>(now), 0.1 * rate});
  }
}

void EffectChain::render(float *left, float *right, Sample from, int n) {
  Sound x;
  std::copy(left, left + n, x[0]);
  std::copy(right, right + n, x[1]);
  for (Slot &s : slots) if (Effect *effect = s.effects[s.now.effect].get()) effect->render(x, from, n, sounding);
  scale(x, trim, from, n);
  std::copy(x[0], x[0] + n, left);
  std::copy(x[1], x[1] + n, right);
}

} // namespace chroma
