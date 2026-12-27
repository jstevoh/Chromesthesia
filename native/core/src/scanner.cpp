#include "scanner.hpp"

namespace chroma {
namespace {
std::optional<RackSettings> rackOf(const Settings &s) {
  const int model = s.choice(CHROMA_RACK_MODEL), bed = s.choice(CHROMA_RACK_BED); // 0 is none in both
  if (!model || s.mode() != SoundMode::points) return std::nullopt;
  RackSettings r;
  r.model = static_cast<RackModel>(model - 1);
  r.bed = bed ? static_cast<RackModel>(bed - 1) : RackModel::none;
  r.timbre = s.get(CHROMA_RACK_TIMBRE); r.tone = s.get(CHROMA_RACK_TONE); r.attack = s.get(CHROMA_RACK_ATTACK); r.decay = s.get(CHROMA_RACK_DECAY);
  r.hold = s.get(CHROMA_RACK_HOLD); r.body = s.get(CHROMA_RACK_BODY); r.drift = s.get(CHROMA_RACK_DRIFT); r.level = s.get(CHROMA_RACK_LEVEL); r.strum = s.get(CHROMA_RACK_STRUM);
  r.space = s.get(CHROMA_RACK_SPACE); r.size = s.get(CHROMA_RACK_SIZE); r.shimmer = s.get(CHROMA_RACK_SHIMMER);
  r.echo = s.get(CHROMA_RACK_ECHO); r.echoTime = s.get(CHROMA_RACK_ECHO_TIME); r.echoFeedback = s.get(CHROMA_RACK_ECHO_FEEDBACK); r.rate = s.get(CHROMA_RACK_RATE);
  for (int i = 0; i < MAX_CABLES; i++) r.cables[static_cast<size_t>(i)] = {s.choice<CableFrom>(CHROMA_RACK_CABLE_FROM, i), s.choice<CableTo>(CHROMA_RACK_CABLE_TO, i), s.get(CHROMA_RACK_CABLE_AMOUNT, i)};
  return r;
}
constexpr double CHANGE_SECONDS = 0.01; // less than there is between two scans
} // namespace

bool ChangeGate::strikes(int i, double at, const Reading &c, double amount) const {
  if (!heard[i]) return true;
  const Reading &was = heard[i]->colour;
  const double r = c.r - was.r, g = c.g - was.g, b = c.b - was.b;
  return at - heard[i]->at >= 0.12 && std::sqrt(r * r + g * g + b * b) / (255 * std::sqrt(3.0)) > amount;
}
void ChangeGate::strike(int i, double at, const Reading &c, double hz, double hold) {
  heard[i] = Heard{c, at, at + std::max(0.15, hold), hz};
}

Scanner::Scanner(double r, std::shared_ptr<const Waves> w) : rate(r), waves(std::move(w)), bus(voiceCountGain(1, true)), volume(1), rack(r), landscape(r) {
  voices.reserve(MAX_VOICES);
  for (int i = 0; i < MAX_VOICES; i++) { voices.emplace_back(rate); voices.back().osc.set(&waves->sine); voices.back().idle = i >= FULL; }
}

bool Scanner::hearsSurface(const Settings &s) {
  for (int k = FIRST[CHROMA_MAP_FREQUENCY]; k < FIRST[CHROMA_MAP_RELEASE + 1]; k++) if (static_cast<int>(s.values[k]) >= EDGES) return true;
  return false;
}
int Scanner::sounding() const { int n = 0; for (const Voice &v : voices) n += v.on; return n; }
void Scanner::renew() { for (Voice &v : voices) { v.hue.reset(); v.offset.reset(); } }
void Scanner::see(Sample from, const float *heights, const Loops &loops, const LoopView &view, const Loops::Place *at) {
  double hz[MAX_VOICES];
  for (int i = 0; i < MAX_VOICES; i++) hz[i] = voices[static_cast<size_t>(i)].hz.highest();
  landscape.look(from, heights, loops, view, at, hz, count);
}
void Scanner::setVolume(double v, Sample now) { volume.to(v, static_cast<double>(now), 0.05 * rate); }
void Scanner::stop(Sample now) {
  for (Voice &v : voices) { v.on = false; v.gate.fade(static_cast<double>(now) + 0.01 * rate, 0.1); }
  rack.stop(now);
}

void Scanner::letGo(Sample now) {
  for (Voice &v : voices) { if (v.on) v.gate.close(static_cast<double>(now), v.release); v.on = false; }
  rack.letGo();
}

void Scanner::scan(const std::optional<Reading> readings[], const Settings &s, double now, bool step, bool onMotion, std::optional<Note> notes[], std::optional<GateMove> gates[], const Palettes &palettes) {
  const bool byColour = s.mode() == SoundMode::colour;
  const Palette &palette = palettes.with(s.choice(CHROMA_COLOUR_COUNT));
  const int voiceCount = s.choice(CHROMA_VOICE_COUNT);
  const bool onChange = s.on(CHROMA_PLAY_ON_CHANGE) && !onMotion;
  if (!onChange) changes.forget();
  if (!onMotion) for (MotionGate &m : motions) m.forget();
  if (count != voiceCount) { count = voiceCount; renew(); changes.forget(); for (MotionGate &m : motions) m.forget(); } // other registers, other places on the path
  const double t = step ? now : now + 0.01 * rate, seconds = t / rate;
  const PitchMode mode = s.choice<PitchMode>(CHROMA_PITCH_MODE);
  const ColourMode colours = s.choice<ColourMode>(CHROMA_COLOUR_MODE);
  const double threshold = s.get(CHROMA_TRIGGER_THRESHOLD), ampMod = s.get(CHROMA_AMP_MOD);

  rack.set(rackOf(s), static_cast<Sample>(std::ceil(now - 1e-6)));

  struct Level { double value; bool opening, silent; };
  std::optional<Level> levels[MAX_VOICES]; // set once every voice's loudness weight is known
  double weights = 0;
  int weighed = 0;

  for (int i = 0; i < MAX_VOICES; i++) {
    notes[i].reset();
    gates[i].reset();
    Voice &v = voices[static_cast<size_t>(i)];
    const int own = settingsOf(i, voiceCount); // whose settings it has
    if (i >= voiceCount || !s.on(voiceCount >= FULL ? CHROMA_VOICE_ON : CHROMA_FEW_VOICE_ON, own)) {
      changes.forget(i);
      motions[i].forget();
      v.gate.fade(t, 0.05);
      rack.voice(rackVoiceOf(i, voiceCount), now, {});
      v.on = false;
      if (i >= FULL && !v.idle && v.gate.over(now)) { v.idle = true; v.heard = false; }
      gates[i] = GateMove{now};
      continue;
    }
    if (!readings[i]) continue;
    v.idle = false;
    const Reading &c = *readings[i];
    const Colour colour = readColour(c.r, c.g, c.b, colours, v.hue);
    if (colour.hasHue) v.hue = colour.hue;
    double traits[TRAITS] = {colour.brightness, colour.hue, colour.saturation, colour.lightness, c.x, c.y, 1 - c.y, c.around.edges, c.around.texture, c.around.size};
    const auto mapped = [&](int id) { return traits[s.choice(id, own)]; };

    const Pitch pitch = pitchOf({mode, s.choice<HueWheel>(CHROMA_HUE_WHEEL), colours, i, voiceCount, s.get(CHROMA_BASE_FREQ), s.get(CHROMA_FREQ_RANGE),
      s.get(CHROMA_FREQ_MOD), s.get(CHROMA_PITCH_MOD_SEMIS), mapped(CHROMA_MAP_FREQUENCY), s.choice(CHROMA_MAP_FREQUENCY, own) == HUE, colour.hasHue,
      s.choice(CHROMA_ROOT_NOTE), v.offset});
    v.offset = pitch.offset;
    double hz = pitch.hz;
    int place = -1;
    double amp = mapped(CHROMA_MAP_AMPLITUDE);
    if (byColour) {
      const Lab under = oklab(c.r, c.g, c.b);
      if (palette.count) {
        // A voice keeps its colour a tenth of a second, or a fine pattern would only buzz.
        // In the black it keeps it too, so that a fading note stays what it was.
        const bool settled = v.isTone() && v.colour < palette.count && ((!step && now - v.since < 0.1 * rate) || lit(under) == 0);
        place = settled ? v.colour : palette.nearest(under, v.colour);
        // A deep blue is as good an instrument as a yellow: light counts against the colour's own.
        traits[BRIGHTNESS] = traits[LIGHTNESS] = std::clamp(0.7 + 1.5 * (under.L - palette.of[place].at.L), 0.0, 1.0);
        // The colour has the instrument and the octave, so the note is the height's where it was the hue's.
        const double trait = s.choice(CHROMA_MAP_FREQUENCY, own) == HUE ? traits[HEIGHT] : mapped(CHROMA_MAP_FREQUENCY);
        hz = colourPitch(place, palette.count, s.get(CHROMA_COLOUR_SPREAD), s.get(CHROMA_BASE_FREQ), s.get(CHROMA_FREQ_RANGE), trait);
      }
      amp = place >= 0 && s.on(CHROMA_COLOUR_ON, place) ? mapped(CHROMA_MAP_AMPLITUDE) * lit(under) : 0;
    }
    if (s.on(CHROMA_SCALE_LOCKED) || s.on(CHROMA_SEQUENCER_ENABLED))
      hz += (quantize(hz, SCALES[s.choice(CHROMA_SCALE)], s.choice(CHROMA_ROOT_NOTE)) - hz) * s.get(CHROMA_QUANTIZE_AMOUNT);

    const Adsr times = envelopeTimes({s.get(CHROMA_ATTACK, own), s.get(CHROMA_DECAY, own), s.get(CHROMA_SUSTAIN, own), s.get(CHROMA_RELEASE, own)},
      {mapped(CHROMA_MAP_ATTACK), mapped(CHROMA_MAP_DECAY), mapped(CHROMA_MAP_SUSTAIN), mapped(CHROMA_MAP_RELEASE)});
    const MotionGate::Heard moves = onMotion ? motions[i].hear(seconds, c.moved, s.get(CHROMA_MOTION_AMOUNT), times.attack + times.decay) : MotionGate::Heard{};
    if (onMotion) {
      // A sounding note keeps its instrument, as it does its pitch; one that is switched off stays quiet.
      if (!moves.strikes && v.isTone() && place >= 0 && v.colour < palette.count) place = v.colour;
      amp = byColour && !(place >= 0 && s.on(CHROMA_COLOUR_ON, place)) ? 0 : moves.strength;
    }
    const double weight = loudnessWeight(hz, s.get(CHROMA_LOUDNESS_CONTOUR));
    weights += weight * weight; weighed++;
    // It takes more light to open a gate than to keep it open, or it chatters at an edge.
    const bool bright = amp > (v.on ? std::max(0.02, threshold * 0.6) : threshold);
    const bool strikes = onMotion ? moves.strikes : onChange && bright && changes.strikes(i, seconds, c, s.get(CHROMA_CHANGE_AMOUNT));
    if (strikes && onChange) changes.strike(i, seconds, c, hz, times.attack + times.decay);
    if (onChange) hz = changes.pitch(i).value_or(hz);
    // The note keeps the colour it was struck on. What goes up bends it up, and what goes right leans that way.
    double lean = 0;
    if (onMotion) {
      if (strikes) motions[i].hz = hz;
      if (motions[i].hz > 0) hz = motions[i].hz * std::pow(2, s.get(CHROMA_MOTION_BEND) * std::tanh(-2 * moves.down) / 12);
      lean = s.get(CHROMA_MOTION_PAN) * std::tanh(2 * moves.across);
    }
    const double pan = std::clamp(mapped(CHROMA_MAP_PAN) * 2 - 1 + lean, -1.0, 1.0);
    const bool on = onMotion ? moves.on && amp > 0 : bright && (!onChange || changes.holds(i, seconds));
    // With Play on change a sounding note keeps its instrument, as it does its pitch.
    if (onChange && !strikes && v.isTone() && place >= 0 && v.colour < palette.count) place = v.colour;

    // A voice's first note is there at once; later ones glide.
    const auto move = [&](Glide &g, double to, double tau) { if (v.heard) g.to(to, now, tau * rate); else g.jump(to, now); };
    const double cents = mode == PitchMode::picture || byColour ? unisonCents(i, voiceCount) : 0;
    const double tuned = hz * std::pow(2, cents / 1200);
    const bool changed = place != v.colour;
    if (place >= 0) {
      Partials tone = INSTRUMENT_TONES[palette.of[place].instrument];
      if (const auto cut = static_cast<float>(s.get(CHROMA_COLOUR_TONE)); cut > 0)
        for (int k = 0; k < TONE_PARTIALS; k++) { float &p = tone.of[k]; p = std::sqrt((1 - cut) * p * p + cut * palette.of[place].row.of[k] * palette.of[place].row.of[k]); }
      if (changed) change(v, place, &tone, tuned, now); else v.tones[v.tone].set(tone);
    } else if (changed) change(v, -1, nullptr, tuned, now);
    if (!changed) move(v.hz, tuned, std::max(0.005, s.get(CHROMA_GLIDE)));
    move(v.cutoff, (800 + mapped(CHROMA_MAP_CUTOFF) * s.get(CHROMA_CUTOFF_MOD)) * std::pow(2, filterOctaves(i, voiceCount)), 0.05);
    move(v.q, std::min(12.0, mapped(CHROMA_MAP_Q) * s.get(CHROMA_Q_MOD)), 0.05);
    move(v.pan, pan, 0.05);
    v.heard = true;

    if (on) {
      const bool opening = strikes || !v.on || (changed && !onChange && !onMotion); // another instrument strikes its note
      levels[i] = Level{amp * weight * ampMod, opening, v.gate.levelAt(t) < 0.001};
      if (opening) v.gate.open(t, times); else v.gate.track(t, times.sustain);
      notes[i] = Note{hz, colour.hue, colour.brightness};
    } else if (v.on) v.gate.close(t, times.release);
    v.on = on;
    v.release = times.release;
    const auto struck = rack.voice(rackVoiceOf(i, voiceCount), now, {hz, std::min(1.0, amp * weight * ampMod * Rack::VOICE_LEVEL),
      std::clamp(mapped(CHROMA_MAP_CUTOFF) + filterOctaves(i, voiceCount) / 5, 0.0, 1.0), pan, on, onChange || onMotion ? std::optional(strikes) : std::nullopt});
    gates[i] = GateMove{struck ? struck->at * rate : t, on, struck ? struck->hz : hz, amp, rack.playing() ? std::optional(struck && struck->strike) : onChange || onMotion ? std::optional(strikes) : changed && place >= 0 ? std::optional(true) : std::nullopt};
    v.osc.set(waves->pick(s.choice(CHROMA_VOICE_WAVE, own), i, voiceCount, hslHue(c.r, c.g, c.b)));
  }

  const double norm = weighed ? std::sqrt(weights / weighed) : 1;
  for (int i = 0; i < MAX_VOICES; i++) if (const auto &l = levels[i]) {
    Glide &level = voices[static_cast<size_t>(i)].level;
    if (l->opening && l->silent) level.jump(l->value / norm, t);
    else level.to(l->value / norm, t, (l->opening ? 0.015 : 0.08) * rate);
  }
  // Falling fast when voices join keeps the sum from overshooting; rising slowly lets releases ring.
  const bool autoLevel = s.on(CHROMA_AUTO_LEVEL);
  const double level = voiceCountGain(sounding(), autoLevel) * (autoLevel ? 1 : fixedLevelLift(voiceCount));
  if (level != busLevel) { bus.to(level, now, (level < busLevel ? 0.015 : 0.25) * rate); busLevel = level; }
}

void Scanner::render(float *left, float *right, const Settings &s, Sample from, int n) {
  float l[BLOCK]{}, r[BLOCK]{}, gain[BLOCK];
  if (from % BLOCK == 0) {
    rack.set(rackOf(s), from);
    if (const double share = s.mode() == SoundMode::landscape; share != landscapeWanted) {
      landscapeWanted = share;
      const auto now = static_cast<double>(from);
      const bool quiet = std::all_of(voices.begin(), voices.end(), [&](const Voice &v) { return v.gate.levelAt(now) < 0.001; });
      if (quiet) landscapeShare.jump(share, now); else landscapeShare.to(share, now, 0.01 * rate);
    }
    mixes = !landscapeShare.still(); // for the whole block, or a host's buffers would be heard
    seen = mixes || landscapeShare.now() > 0;
    if (!seen) landscape.clear();
  }
  renderOscillators(l, r, from, n);
  rack.render(l, r, from, n);
  volume.fill(gain, from, n);
  for (int k = 0; k < n; k++) { left[k] += l[k] * gain[k]; right[k] += r[k] * gain[k]; }
}

void Scanner::change(Voice &v, int colour, const Partials *tone, double hz, double now) {
  v.lastWasTone = v.isTone();
  v.lastHz = static_cast<float>(v.hz.now());
  v.fading = v.heard ? static_cast<int>(CHANGE_SECONDS * rate) : 0;
  v.colour = colour;
  v.since = now;
  if (tone) { v.tone ^= 1; v.tones[v.tone].jump(*tone, hz); }
  v.hz.jump(hz, now);
}

void Scanner::source(Voice &v, float *out, const float *hz, Sample from, int n) {
  if (v.isTone()) v.tones[v.tone].fill(out, hz, from, n); else v.osc.fill(out, hz, n);
  if (!v.fading) return;
  const int m = std::min(n, v.fading); // no further, or where a buffer ends would move its phase
  float last[BLOCK], still[BLOCK];
  std::fill(still, still + m, v.lastHz);
  if (v.lastWasTone) v.tones[v.isTone() ? v.tone ^ 1 : v.tone].fill(last, still, from, m); else v.osc.fill(last, still, m);
  const auto whole = static_cast<float>(static_cast<int>(CHANGE_SECONDS * rate));
  for (int k = 0; k < m; k++) out[k] += (last[k] - out[k]) * static_cast<float>(v.fading--) / whole;
}

void Scanner::renderOscillators(float *l, float *r, Sample from, int n) {
  constexpr int STEP = 8; // a moving filter or pan is worked out every so many samples
  float sound[BLOCK], hz[BLOCK], picture[BLOCK], share[BLOCK], cutoff[BLOCK], q[BLOCK], level[BLOCK], pan[BLOCK];
  if (seen) landscapeShare.fill(share, from, n);
  for (int i = 0; i < MAX_VOICES; i++) {
    Voice &v = voices[static_cast<size_t>(i)];
    if (v.idle) continue;
    v.hz.fill(hz, from, n); v.cutoff.fill(cutoff, from, n); v.q.fill(q, from, n); v.pan.fill(pan, from, n); v.level.fill(level, from, n);
    if (!seen || mixes) source(v, sound, hz, from, n);
    if (seen) landscape.fill(i, mixes ? picture : sound, hz, n);
    if (mixes) for (int k = 0; k < n; k++) sound[k] += (picture[k] - sound[k]) * share[k];
    v.gate.apply(level, from, n);
    for (int k = 0; k < n; k++) {
      if ((from + k) % STEP == 0) {
        if (cutoff[k] != v.setHz || q[k] != v.setQ) v.filter.set(v.setHz = cutoff[k], v.setQ = q[k], rate);
        if (pan[k] != v.setPan) {
          const float x = (std::clamp(v.setPan = pan[k], -1.0f, 1.0f) + 1) * 0.78539816f;
          v.leftGain = std::cos(x); v.rightGain = std::sin(x);
        }
      }
      const float y = v.filter.next(sound[k]) * level[k];
      l[k] += y * v.leftGain; r[k] += y * v.rightGain;
    }
  }
  bus.fill(level, from, n);
  for (int k = 0; k < n; k++) { l[k] *= level[k]; r[k] *= level[k]; }
}

} // namespace chroma
