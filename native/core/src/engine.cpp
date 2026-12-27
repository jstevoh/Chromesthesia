// The engine behind chroma_core.h: the picture, the scan path and its clock, the parts that
// sound and the way out. It scans on the audio thread, by counting samples, so the timing is
// exact, the same settings always make the same sound, and nothing waits for the screen.
#include "chroma_core.h"
#include "clock_in.hpp"
#include "clock_out.hpp"
#include "colours.hpp"
#include "drone.hpp"
#include "effects.hpp"
#include "formula.hpp"
#include "handoff.hpp"
#include "host.hpp"
#include "input.hpp"
#include "landscape.hpp"
#include "master.hpp"
#include "note_out.hpp"
#include "scanner.hpp"
#include "score.hpp"
#include "sequencer.hpp"
#include <algorithm>
#include <bit>
#include <cstring>
#include <mutex>
#include <utility>

namespace chroma {
namespace {

struct Picture {
  std::vector<uint8_t> rgba;
  int w = 0, h = 0;
  std::vector<float> heights{};
  Palettes palettes{};
  Motion motion{};
  uint32_t nth = 0; // of a video's or a camera's frames; 0 stands still
};

constexpr const char *START_X = "(t * 500) % w", *START_Y = "(i / n) * h";
double undb(double db) { return std::pow(10, db / 20); }
constexpr double SCANS_A_SECOND = 60;
constexpr double LEAD = 0.05; // s from Play to the first step
constexpr Sample SHOW_EVERY = 4 * BLOCK; // about 94 times a second at 48 kHz
constexpr Sample NOTES_EVERY = 8 * SHOW_EVERY; // a score's notes: their names must stay long enough to be read
constexpr Sample SCAN_GRID = 128; // scans fall on these, as they do on Web Audio's blocks

} // namespace
} // namespace chroma

using namespace chroma;

struct ChromaEngine {
  explicit ChromaEngine(double r) : ChromaEngine(r, std::make_shared<const EffectShare>(r, std::make_shared<const Waves>(r))) {}
  ChromaEngine(double r, const std::shared_ptr<const EffectShare> &share) : rate(r), scanner(r, share->waves), score(r), effects(share), drone(share), sequencer(share), input(r), master(r, std::make_shared<const Impulse>(Master::room(r), r)) {
    for (int id = 0; id < PARAMS; id++) for (int k = 0; k < INFO[id].count; k++) {
      shared[FIRST[id] + k].store(INFO[id].usual, std::memory_order_relaxed);
      now.values[FIRST[id] + k] = base.values[FIRST[id] + k] = INFO[id].usual;
    }
  }

  // ---------- Both threads ----------
  std::atomic<double> shared[VALUES];
  std::atomic<uint32_t> edition{0}; // odd while a patch is loading
  std::atomic<uint32_t> renewals{0};
  std::atomic<bool> playing{false};
  Handoff<Formula> formulas[2];
  Handoff<Picture> pictures;
  std::atomic<uint32_t> frameSeen{0};
  Handoff<std::shared_ptr<const Loops>> loops;
  struct Shown { std::atomic<float> x{0.5f}, y{0.5f}, hz{0}; std::atomic<bool> shown{false}; } shown[CHROMA_POINTS];
  std::atomic<int> sounding{0};
  std::atomic<float> playhead{-1};
  std::atomic<double> inputLevel{1};
  std::atomic<bool> inputThrough{false};
  std::atomic<float> peak{0}, reduction{0};
  NoteOut midi;
  std::atomic<int> step{-1};        // the drone sequencer's
  std::atomic<bool> followsClock{false}, sendsClock{false};
  std::atomic<uint32_t> clockCalls{0}; // to chroma_send_clock
  ClockIn clockIn;
  std::atomic<uint64_t> taps{0};    // its steps to play by hand, a bit for each

  // ---------- The thread that brings the pictures ----------
  MotionSense sense;
  uint32_t frames = 0;
  Motion lastMotion; // the last frame's, in case the audio thread never gets to it

  // ---------- Every thread but the audio one ----------
  std::mutex drawing; // of what follows
  Formula path[2]{Formula::parse(START_X), Formula::parse(START_Y)};
  int pictureW = 0, pictureH = 0;
  bool loading = false, stale = false; // between begin and end: the loops wait for both formulas
  std::shared_ptr<const Loops> drawn;
  PaletteMaker palettes;
  /// After a change to what the loops are made from. `drawing` is held.
  void redraw() {
    stale = true;
    if (loading || pictureW < 1) return;
    stale = false;
    drawn = std::make_shared<const Loops>(path[0], path[1], pictureW, pictureH);
    loops.give(drawn);
  }
  /// The picture from now on; `nth` as in Picture.
  void show(const uint8_t *rgba, int w, int h, Motion motion, uint32_t nth) {
    Picture p{std::vector<uint8_t>(rgba, rgba + static_cast<size_t>(w) * static_cast<size_t>(h) * 4), w, h, {}, {}, std::move(motion), nth};
    p.heights = heightsOf(p.rgba, w, h);
    const std::lock_guard lock(drawing);
    p.palettes = palettes.read(rgba, w, h);
    pictures.give(std::move(p));
    if (w == pictureW && h == pictureH) return;
    pictureW = w; pictureH = h;
    redraw();
  }

  // ---------- The audio thread ----------
  double rate;
  Settings now, base; // what is heard, and the settings without the host's key and tempo
  Host host;
  Picture picture;
  ScanFormula paths[2]{ScanFormula(START_X), ScanFormula(START_Y)};
  Scanner scanner;
  Score score;
  bool scoring = false;
  EffectChain effects;
  Drone drone;
  Sequencer sequencer;
  InputPlayer input;
  Master master;
  Sample clock = 0;
  double heardFrom = 0; // s: when sample 0 was heard, on the caller's clock
  Sample quietFrom = 0; // the block from which nothing of what was stopped is heard
  bool wasPlaying = false, wasStepping = false;
  uint32_t renewed = 0;
  int64_t scans = 0; Sample scansFrom = 0;
  double nextStep = 0, lastStep = -1, heardVolume = 1, heardMaster = 0.5, heardTrim = 0; // dB
  bool heardPlay = false;
  // In a host: whether it sounded and was led by the song, the sixteenths of the song that the scanner and the drone
  // sequencer play next, and whether a key struck between two of them is played at once.
  bool wasOpen = false, wasLed = false, early = false;
  int64_t sixteenth = 0, seqSixteenth = 0;
  bool wasSeqLed = false; // the drone sequencer kept to the song
  bool wasLeading = false; // the engine's own tempo has a place in a song, for others to follow
  ClockOut clockOut;
  uint32_t heardCalls = 0;
  MasterEffects heardEffects{0, 0, 0, 1};
  double scanTime = 0;
  Sample movedAt = 0; // when the last frame came
  bool motionRead = true; // a scan has heard what moved in it
  float raw[2][CHROMA_POINTS]{};
  std::shared_ptr<const Loops> rounds;
  Loops::Place places[MAX_VOICES]{}; // where the points are, in pixels
  struct { double x = 0, y = 0; } drift[CHROMA_POINTS];

  /// The settings, whole: never half of one patch and half of the next.
  void refresh() {
    const uint32_t before = edition.load(std::memory_order_acquire);
    if (before & 1) return;
    Settings next;
    for (int k = 0; k < VALUES; k++) next.values[k] = shared[k].load(std::memory_order_relaxed);
    std::atomic_thread_fence(std::memory_order_acquire);
    if (edition.load(std::memory_order_relaxed) != before) return;
    base = next;
    for (int axis = 0; axis < 2; axis++) formulas[axis].take([&](Formula &f) { paths[axis].set(f); });
    pictures.take([&](Picture &p) {
      std::swap(p, picture);
      if (picture.nth && !motionRead) picture.motion.add(p.motion);
      motionRead = false;
      movedAt = clock;
      frameSeen.store(picture.nth, std::memory_order_release);
    });
    loops.take([&](std::shared_ptr<const Loops> &l) { std::swap(l, rounds); });
    if (const uint32_t r = renewals.load(std::memory_order_acquire); r != renewed) {
      renewed = r;
      scanner.renew();
      effects.renew();
      drone.renew();
      sequencer.renew();
    }
  }

  /// Whether the scan points play in this mode. One that reads the picture in another way says no
  /// here: the scanner then lets its notes go, and the mode's class renders beside it in `render`.
  static bool scansPoints(SoundMode mode) {
    switch (mode) { case SoundMode::points: case SoundMode::landscape: case SoundMode::colour: return true; case SoundMode::score: return false; }
    return false;
  }

  static EffectSettings scannerEffects(const Settings &s) { return EffectSettings::from(s, CHROMA_CHARACTER_EFFECT, CHROMA_CHARACTER_PARAMS); }
  /// Control thread: what these settings need that takes memory, before they are heard.
  void prepare() {
    Settings s;
    for (int k = 0; k < VALUES; k++) s.values[k] = shared[k].load(std::memory_order_relaxed);
    effects.prepare(scannerEffects(s));
    drone.prepare(s);
    sequencer.prepare(s);
  }

  void levels() {
    const bool heard = wasPlaying && now.on(CHROMA_SYNTH_ENABLED);
    if (const double v = heard ? now.get(CHROMA_SYNTH_VOLUME) : 0; v != heardVolume) { scanner.setVolume(v, clock); heardVolume = v; }
    if (const double v = now.get(CHROMA_MASTER_VOLUME); v != heardMaster || wasPlaying != heardPlay) { master.setLevel(heardMaster = v, heardPlay = wasPlaying, clock); }
    if (const double v = now.get(CHROMA_SCANNER_TRIM); v != heardTrim) effects.setTrim(undb(heardTrim = v), clock);
    input.setLevel(inputLevel.load(std::memory_order_relaxed), inputThrough.load(std::memory_order_relaxed), undb(heardTrim), clock);
    const MasterEffects e{now.get(CHROMA_MASTER_REVERB_SEND), now.get(CHROMA_MASTER_COMPRESSION), now.get(CHROMA_MASTER_SATURATION), now.get(CHROMA_MASTER_FILTER_CUTOFF)};
    if (e != heardEffects) master.setEffects(heardEffects = e, clock);
    master.setCeiling(now.get(CHROMA_LIMITER_CEILING));
    drone.set(now, wasPlaying, clock);
  }

  Reading read(double x, double y) const {
    const int w = picture.w, h = picture.h, px = static_cast<int>(x), py = static_cast<int>(y), size = static_cast<int>(now.get(CHROMA_SCAN_POINT_SIZE));
    const auto pixel = [&](int cx, int cy) { return &picture.rgba[(static_cast<size_t>(cy) * static_cast<size_t>(w) + static_cast<size_t>(cx)) * 4]; };
    double sum[3] = {};
    int n = 0;
    const int radius = size / 2, x0 = std::max(0, px - radius), x1 = std::min(w - 1, px + radius), y0 = std::max(0, py - radius), y1 = std::min(h - 1, py + radius);
    if (size <= 1) { const uint8_t *p = pixel(px, py); for (int c = 0; c < 3; c++) sum[c] = p[c]; n = 1; }
    else {
      const int span = std::max({x1 - x0, y1 - y0, 1}), stride = span > 5 ? (span + 4) / 5 : 1; // about 25 pixels at most
      for (int cy = y0; cy <= y1; cy += stride) for (int cx = x0; cx <= x1; cx += stride) { const uint8_t *p = pixel(cx, cy); for (int c = 0; c < 3; c++) sum[c] += p[c]; n++; }
    }
    return {sum[0] / n, sum[1] / n, sum[2] / n, x / w, y / h};
  }

  /// `seconds` since the scan before, which is how far the path moves.
  void scan(double seconds, bool step, double when) {
    const int w = picture.w, h = picture.h;
    if (w < 1 || h < 1) return;
    const int voices = now.choice(CHROMA_VOICE_COUNT);
    const double speed = now.get(CHROMA_SCAN_SPEED);
    scanTime += seconds * (now.on(CHROMA_SCAN_SPEED_SYNCED) ? now.get(CHROMA_BPM) / 60 * 0.25 * speed : speed * 0.6);
    for (int axis = 0; axis < 2; axis++) paths[axis].positions(scanTime, w, h, raw[axis], voices);

    const bool evolving = now.on(CHROMA_EVOLVING);
    const double mutation = now.get(CHROMA_MUTATION_AMOUNT), scale = now.get(CHROMA_SCAN_SCALE);
    std::optional<Reading> readings[MAX_VOICES];
    std::optional<Note> notes[MAX_VOICES];
    double at[MAX_VOICES][2]{};
    const bool around = Scanner::hearsSurface(now);
    for (int i = 0; i < voices; i++) {
      const int place = voices >= FULL ? i : static_cast<int>(pathPlace(i, voices)); // `raw` has more voices' own places
      double x = raw[0][place], y = raw[1][place];
      if (evolving) { x += drift[i].x * w * mutation; y += drift[i].y * h * mutation; }
      x = (x - w / 2.0) * scale + w * now.get(CHROMA_SCAN_CENTER_X);
      y = (y - h / 2.0) * scale + h * now.get(CHROMA_SCAN_CENTER_Y);
      at[i][0] = x = std::clamp(x, 0.0, w - 1.0);
      at[i][1] = y = std::clamp(y, 0.0, h - 1.0);
      if (std::isnan(x) || std::isnan(y)) continue;
      places[i] = {static_cast<float>(x), static_cast<float>(y)};
      readings[i] = read(x, y);
      if (around) readings[i]->around = surfaceAt(picture.rgba.data(), w, h, static_cast<int>(x), static_cast<int>(y));
    }
    // Without a new frame nothing moves: a paused video, or a camera that was covered by another app.
    const bool onMotion = now.on(CHROMA_PLAY_ON_MOTION) && picture.nth;
    if (onMotion && (step ? !motionRead : static_cast<double>(clock - movedAt) < 0.12 * rate))
      for (auto &r : readings) if (r) r->moved = picture.motion.at(r->x, r->y);
    motionRead = true;
    std::optional<GateMove> gates[MAX_VOICES];
    scanner.scan(readings, now, when, step, onMotion, notes, gates, picture.palettes);
    for (int i = 0; i < MAX_VOICES; i++) if (const auto &g = gates[i]) midi.voice(i, heardAt(g->at), g->on, g->hz, g->level, g->strike);

    const double keep = std::pow(0.95, seconds * 60);
    for (int i = 0; i < MAX_VOICES; i++) {
      Shown &s = shown[i];
      s.shown.store(i < voices, std::memory_order_relaxed);
      s.hz.store(notes[i] ? static_cast<float>(notes[i]->hz) : 0, std::memory_order_relaxed);
      if (i < voices) { s.x.store(static_cast<float>(at[i][0] / w), std::memory_order_relaxed); s.y.store(static_cast<float>(at[i][1] / h), std::memory_order_relaxed); }
      if (evolving && notes[i]) {
        drift[i].x = drift[i].x * keep + (notes[i]->hue - 0.5) * 2 * (1 - keep);
        drift[i].y = drift[i].y * keep + (notes[i]->brightness - 0.5) * 2 * (1 - keep);
      }
    }
    sounding.store(scanner.sounding(), std::memory_order_relaxed);
  }

  /// What the screen shows of a score: the playhead, and the loudest rows as points on it.
  void showScore() {
    const float x = static_cast<float>(score.playhead());
    playhead.store(x, std::memory_order_relaxed);
    for (int i = 0; i < Score::PEAKS; i++) shown[i].x.store(x, std::memory_order_relaxed);
    if (scoring && clock % NOTES_EVERY != 0) return;
    Score::Peak peaks[Score::PEAKS];
    const int count = score.peaks(peaks);
    for (int i = 0; i < CHROMA_POINTS; i++) {
      const bool on = i < count;
      if (on) shown[i].y.store(static_cast<float>(peaks[i].y), std::memory_order_relaxed);
      shown[i].hz.store(on ? static_cast<float>(peaks[i].hz) : 0, std::memory_order_relaxed);
      shown[i].shown.store(on, std::memory_order_relaxed);
    }
    sounding.store(count, std::memory_order_relaxed);
  }

  /// When a sample is heard, in ms on the caller's clock.
  double heardAt(double sample) const { return 1000 * (heardFrom + sample / rate); }
  void stopScanner() { scanner.stop(clock); midi.allOff(heardAt(static_cast<double>(clock))); }

  Sample nextFrame() const {
    const double at = static_cast<double>(scansFrom) + static_cast<double>(scans) * rate / SCANS_A_SECOND;
    return (static_cast<Sample>(std::ceil(at - 1e-6)) + SCAN_GRID - 1) / SCAN_GRID * SCAN_GRID;
  }

  /// The drone sequencer's settings and what it has due.
  void sequence(bool play, bool scannerSteps, bool starts) {
    std::optional<Sequencer::Lead> lead; // from a host
    const bool led = wasLed && now.on(CHROMA_SEQ_SYNCED);
    if (led) {
      if (starts || !wasSeqLed || !sequencer.running()) seqSixteenth = nextSixteenth(); // while Sync was off, the song went on without it
      const double swing = seqSixteenth & 1 ? std::min(0.9, now.get(CHROMA_SEQ_SWING)) : 0;
      lead = {host.sampleOf((static_cast<double>(seqSixteenth) + swing) / 4, rate), static_cast<int>(seqSixteenth & (CHROMA_STEPS - 1))};
    } else if (starts) lead = {static_cast<double>(clock), 0};
    wasSeqLed = led;
    sequencer.set(now, play, scannerSteps ? std::optional(nextStep) : std::nullopt, clock, lead);
    if (led && sequencer.stepped()) seqSixteenth++;
    uint64_t asked = taps.exchange(0, std::memory_order_relaxed);
    if (play) for (; asked; asked &= asked - 1) { const int k = std::countr_zero(asked); sequencer.tap(now, k / CHROMA_STEPS, k % CHROMA_STEPS, clock); }
    if (!sequencer.stepped()) return;
    step.store(sequencer.step(), std::memory_order_relaxed);
    // Generative mode's changes are settings like any other, so that the screen shows them and a
    // patch keeps them. One that was moved or loaded meanwhile stays as it is.
    if (edition.load(std::memory_order_acquire) & 1) return;
    for (const auto &c : sequencer.changes()) { double was = c.was; shared[FIRST[c.id] + c.index].compare_exchange_strong(was, c.value, std::memory_order_relaxed); }
  }

  int64_t nextSixteenth() const { return static_cast<int64_t>(std::ceil(4 * host.beatAt(clock, rate) - 1e-3)); }

  /// What a host's keys and song ask for at `clock`. Returns whether the sound starts here: at a key, with the
  /// song, or where the song has jumped to.
  bool follow(bool play) {
    const bool open = play && host.open(), struck = host.takeStrike(), jumped = host.takeJump(), leads = play && host.leading();
    const bool starts = open && (struck || jumped || !wasOpen || (leads && !wasLed));
    if (wasOpen && (!open || struck)) { scanner.letGo(clock); midi.allOff(heardAt(static_cast<double>(clock))); }
    if (wasOpen && !open) hush();
    if (leads && (jumped || !wasLed)) sixteenth = nextSixteenth(); // before a key is held, too
    wasOpen = open; wasLed = leads;
    if (!starts) return false;
    scansFrom = clock; scans = 0; wasStepping = false; early = false;
    if (!leads) return true;
    // The path is where the song is, so that a song sounds the same from wherever it is played.
    const bool stepping = now.on(CHROMA_SEQUENCER_ENABLED);
    const double at = 4 * host.beatAt(clock, rate), speed = now.get(CHROMA_SCAN_SPEED);
    sixteenth = nextSixteenth();
    // A key between two steps is heard at once, and the step after it is left out if it comes too soon.
    early = struck && stepping && static_cast<double>(sixteenth) - at > 1e-3;
    const double beats = std::max(0.0, (stepping ? static_cast<double>(sixteenth) - early : at) / 4);
    if (early && static_cast<double>(sixteenth) - at < 0.5) sixteenth++;
    scanTime = beats * (now.on(CHROMA_SCAN_SPEED_SYNCED) ? 0.25 : 60 / now.get(CHROMA_BPM) * 0.6) * speed;
    scanner.renew();
    for (auto &d : drift) d = {};
    return true;
  }
  /// No point sounds, as the picture shows it.
  void hush() {
    sounding.store(0, std::memory_order_relaxed);
    for (Shown &s : shown) s.hz.store(0, std::memory_order_relaxed);
  }

  /// Does what is due at `clock`. Returns the sample something is next due at.
  Sample due() {
    const bool play = playing.load(std::memory_order_acquire);
    if (play != wasPlaying) {
      wasPlaying = play;
      if (play) {
        scansFrom = clock; scans = 0; wasStepping = false;
        effects.renew();
        drone.renew();
        sequencer.renew();
        effects.jumpTrim(undb(heardTrim = now.get(CHROMA_SCANNER_TRIM)));
      }
      else {
        quietFrom = (clock + static_cast<Sample>(2 * rate)) / BLOCK;
        stopScanner();
        hush();
      }
    }
    const bool hosted = host.there(), starts = hosted && follow(play);
    if (!hosted) wasOpen = wasLed = early = false;
    const bool sounds = play && now.on(CHROMA_SYNTH_ENABLED) && (!hosted || wasOpen);
    const bool stepping = now.on(CHROMA_SEQUENCER_ENABLED), scanning = sounds && scansPoints(now.mode());
    const bool waits = wasLeading && wasLed && host.beatAt(clock, rate) < 0; // the others begin with the first beat
    if (const bool on = sounds && now.mode() == SoundMode::score && !waits; on != scoring || (on && starts)) {
      scoring = on;
      // With a song it reads where the song is, as the path does.
      if (on) score.start(hosted && wasLed ? std::max(0.0, host.beatAt(clock, rate)) * 60 / now.get(CHROMA_BPM) : 0);
      else { score.stop(); showScore(); playhead.store(-1, std::memory_order_relaxed); }
    }
    if (!scanning && scanner.sounding()) stopScanner();
    if (stepping != wasStepping) {
      wasStepping = stepping;
      if (stepping) { nextStep = static_cast<double>(clock) + (hosted ? 0 : LEAD * rate); lastStep = -1; if (wasLed && !starts) sixteenth = nextSixteenth(); }
      else { scansFrom = clock; scans = 0; }
    }
    sequence(play, stepping && scanning, starts);
    const Sample wake = sequencer.running() ? std::max(clock + 1, sequencer.wake()) : clock + BLOCK;
    if (stepping) {
      const double length = 60 * rate / (now.get(CHROMA_BPM) * 4.0);
      // Synced, there is one grid: the scanner's steps are the drone sequencer's, with its swing.
      const bool led = now.on(CHROMA_SEQ_SYNCED) && sequencer.running();
      if (wasLed && !early) nextStep = host.sampleOf(static_cast<double>(sixteenth) / 4, rate);
      if (led) nextStep = sequencer.stepped() ? sequencer.steppedAt() : sequencer.next();
      if (led ? sequencer.stepped() : static_cast<double>(clock) >= nextStep - 1e-6) {
        if (scanning) scan((led && lastStep >= 0 ? nextStep - lastStep : length) / rate, true, nextStep);
        lastStep = nextStep;
        if (led) sixteenth = seqSixteenth; else if (!early) sixteenth++;
        early = false;
        nextStep = led ? sequencer.next() : wasLed ? host.sampleOf(static_cast<double>(sixteenth) / 4, rate) : nextStep + length;
      }
      return std::min(wake, std::max(clock + 1, static_cast<Sample>(std::ceil(nextStep - 1e-6))));
    }
    if (starts || clock >= nextFrame()) {
      if (scanning) scan(1 / SCANS_A_SECOND, false, static_cast<double>(clock));
      if (starts) scans = 1;
      while (clock >= nextFrame()) scans++;
    }
    return std::min(wake, nextFrame());
  }

  /// One tempo with others: the song is another's, by its clock, or this engine's own when others follow it.
  void keepTime(int frames) {
    const bool follows = followsClock.load(std::memory_order_relaxed), sends = sendsClock.load(std::memory_order_relaxed);
    if (follows || sends) {
      const bool play = playing.load(std::memory_order_relaxed);
      ClockIn::Song song = follows ? clockIn.at(heardAt(static_cast<double>(clock)) / 1000) : ClockIn::Song{};
      const bool leads = sends && play && !song.moves;
      if (leads) {
        if (!(song.tempo > 0)) song.tempo = base.get(CHROMA_BPM);
        song.beat = wasLeading ? host.beatAt(clock, rate) : -LEAD * song.tempo / 60; // Start reaches the others before the first beat
        song.moves = true;
      }
      wasLeading = leads;
      host.song(song.tempo, song.beat, song.moves, clock, rate);
    } else wasLeading = false;
    if (const uint32_t c = clockCalls.load(std::memory_order_acquire); c != heardCalls) { heardCalls = c; clockOut.again(midi, heardAt(static_cast<double>(clock))); }
    clockOut.send(midi, sends && playing.load(std::memory_order_relaxed) && host.leading(), host, clock, frames, rate, [this](double sample) { return heardAt(sample); });
  }

  static LoopView viewOf(const Settings &s, int w, int h) {
    return {static_cast<double>(w), static_cast<double>(h), s.get(CHROMA_SCAN_SCALE), s.get(CHROMA_SCAN_CENTER_X), s.get(CHROMA_SCAN_CENTER_Y), s.get(CHROMA_LANDSCAPE_REACH), s.get(CHROMA_LANDSCAPE_SMOOTH)};
  }

  void render(float *left, float *right, int frames) {
    float most = 0;
    refresh();
    keepTime(frames);
    midi.refresh(heardAt(static_cast<double>(clock)));
    while (frames > 0) {
      refresh();
      now = base;
      if (host.there()) host.put(now, playing.load(std::memory_order_relaxed) && host.open());
      const Sample until = due();
      levels();
      const Sample block = (clock / BLOCK + 1) * BLOCK; // settings are heard on one grid, whatever the host's buffer
      const int n = static_cast<int>(std::min<Sample>({static_cast<Sample>(frames), until - clock, block - clock}));
      std::fill(left, left + n, 0.0f);
      std::fill(right, right + n, 0.0f);
      if (clock % BLOCK == 0 && rounds && !picture.heights.empty() && scanner.usesLandscape(now)) scanner.see(clock, picture.heights.data(), *rounds, viewOf(now, picture.w, picture.h), places);
      scanner.render(left, right, now, clock, n);
      score.render(left, right, now, {picture.rgba.data(), picture.w, picture.h}, clock, n);
      if (scoring && clock % SHOW_EVERY == 0) showScore();
      const bool scanning = scanner.sounding() > 0 || score.sounding(), heard = wasPlaying || clock / BLOCK < quietFrom, given = input.render(clock, n, wasPlaying);
      if (given) input.addToEffects(left, right, n);
      if (heard) {
        effects.setSounding(scanning);
        effects.set(scannerEffects(now), clock);
        effects.render(left, right, clock, n);
      }
      if (given) input.addToMaster(left, right, n);
      drone.render(left, right, clock, n, scanning, heard);
      sequencer.render(left, right, clock, n, scanning, heard);
      master.render(left, right, clock, n);
      for (int k = 0; k < n; k++) most = std::max({most, std::fabs(left[k]), std::fabs(right[k])});
      clock += n; left += n; right += n; frames -= n;
    }
    if (most > peak.load(std::memory_order_relaxed)) peak.store(most, std::memory_order_relaxed);
    reduction.store(static_cast<float>(master.reduction()), std::memory_order_relaxed);
  }
};

namespace {
bool known(int id, int index) { return id >= 0 && id < PARAMS && index >= 0 && index < INFO[id].count; }
}

ChromaEngine *chroma_create(double sample_rate) { return new ChromaEngine(std::clamp(sample_rate, 8000.0, 384000.0)); }
void chroma_destroy(ChromaEngine *e) { delete e; }

void chroma_set(ChromaEngine *e, int id, int index, double value) {
  if (!known(id, index) || std::isnan(value)) return;
  const double held = std::clamp(value, INFO[id].min, INFO[id].max);
  e->shared[FIRST[id] + index].store(INFO[id].stepped ? std::floor(held + 0.5) : held, std::memory_order_relaxed);
}
double chroma_get(const ChromaEngine *e, int id, int index) { return known(id, index) ? e->shared[FIRST[id] + index].load(std::memory_order_relaxed) : 0; }

void chroma_begin(ChromaEngine *e) {
  { const std::lock_guard lock(e->drawing); e->loading = true; }
  e->edition.fetch_add(1, std::memory_order_relaxed);
  std::atomic_thread_fence(std::memory_order_release);
}
void chroma_end(ChromaEngine *e, bool fresh) {
  { const std::lock_guard lock(e->drawing); e->loading = false; if (e->stale) e->redraw(); }
  if (fresh) e->prepare();
  if (fresh) e->renewals.fetch_add(1, std::memory_order_release);
  e->edition.fetch_add(1, std::memory_order_release);
}

bool chroma_is_formula(const char *text) {
  try {
    ScanFormula::tried(text);
    return true;
  } catch (const std::exception &) { return false; }
}

bool chroma_trace(const char *text, const double *times, int time_count, int points, double width, double height, double *out) {
  try {
    const Formula f = ScanFormula::tried(text);
    for (int k = 0; k < time_count; k++)
      for (int i = 0; i < points; i++) *out++ = f.at(times[k], i, ScanFormula::POINTS, width, height);
    return true;
  } catch (const std::exception &) { return false; }
}

bool chroma_set_formula(ChromaEngine *e, int axis, const char *text, char *why, size_t why_size) {
  const auto tell = [&](const char *what) { if (why && why_size) { std::strncpy(why, what, why_size - 1); why[why_size - 1] = '\0'; } };
  tell("");
  if (axis < 0 || axis > 1) return false;
  try {
    Formula f = ScanFormula::tried(text);
    const std::lock_guard lock(e->drawing);
    e->path[axis] = f;
    e->formulas[axis].give(std::move(f));
    e->redraw();
    return true;
  } catch (const std::exception &x) { tell(x.what()); return false; }
}

void chroma_set_picture(ChromaEngine *e, const uint8_t *rgba, int w, int h) {
  if (!rgba || w < 1 || h < 1) return;
  e->sense.forget();
  e->lastMotion = {};
  e->show(rgba, w, h, {}, 0);
}
void chroma_set_frame(ChromaEngine *e, const uint8_t *rgba, int w, int h, double seconds) {
  if (!rgba || w < 1 || h < 1) return;
  Motion motion;
  if (chroma_get(e, CHROMA_PLAY_ON_MOTION, 0) >= 0.5) motion = e->sense.see(rgba, w, h, seconds); else e->sense.forget();
  if (e->frameSeen.load(std::memory_order_acquire) != e->frames) motion.add(e->lastMotion);
  e->lastMotion = motion;
  if (++e->frames == 0) e->frames = 1;
  e->show(rgba, w, h, std::move(motion), e->frames);
}
int chroma_read_colours(ChromaEngine *e, ChromaColour out[CHROMA_COLOURS]) {
  const std::lock_guard lock(e->drawing);
  const Palette &p = e->palettes.last().with(static_cast<int>(chroma_get(e, CHROMA_COLOUR_COUNT, 0)));
  const auto byte = [](double v) { return static_cast<uint8_t>(std::clamp(v + 0.5, 0.0, 255.0)); };
  for (int k = 0; k < p.count; k++) out[k] = {byte(p.of[k].r), byte(p.of[k].g), byte(p.of[k].b), static_cast<float>(p.of[k].share), INSTRUMENT_NAMES[p.of[k].instrument]};
  return p.count;
}

struct ChromaInput { std::shared_ptr<Input> held; };
ChromaInput *chroma_input_create(const ChromaEngine *e, double sample_rate) { return new ChromaInput{std::make_shared<Input>(sample_rate, e->rate)}; }
void chroma_input_release(ChromaInput *input) { delete input; }
void chroma_input_write(ChromaInput *input, const float *left, const float *right, int frames, double ahead, bool fresh) { input->held->write(left, right, frames, ahead, fresh); }
void chroma_set_input(ChromaEngine *e, const ChromaInput *input) { e->input.plug(input ? input->held : nullptr); }
double chroma_bus_delay(const ChromaEngine *e) { return e->master.delay(); }
void chroma_set_input_level(ChromaEngine *e, double level, bool through_effects) {
  if (!std::isnan(level)) e->inputLevel.store(std::clamp(level, 0.0, 4.0), std::memory_order_relaxed);
  e->inputThrough.store(through_effects, std::memory_order_relaxed);
}

void chroma_set_playing(ChromaEngine *e, bool playing) {
  if (playing && !e->playing.load(std::memory_order_relaxed)) {
    e->prepare();
    e->taps.store(0, std::memory_order_relaxed); // tapped while stopped: not to be heard now
  }
  e->playing.store(playing, std::memory_order_release);
}

void chroma_host(ChromaEngine *e, ChromaPlays plays, bool keys_pick, bool follows_tempo) { e->host.ask(plays, keys_pick, follows_tempo); }
void chroma_midi(ChromaEngine *e, uint8_t status, uint8_t a, uint8_t b) { e->host.midi(status, a, b, e->base); }
void chroma_song(ChromaEngine *e, double tempo, double beat, bool moving) { e->host.song(tempo, beat, moving, e->clock, e->rate); }

static void keepsTime(ChromaEngine *e) {
  if (e->followsClock.load(std::memory_order_relaxed) || e->sendsClock.load(std::memory_order_relaxed)) e->host.ask(CHROMA_ALWAYS, false, true);
  else e->host.leave();
}
void chroma_follow_clock(ChromaEngine *e, bool follows) { e->followsClock.store(follows, std::memory_order_relaxed); keepsTime(e); }
void chroma_send_clock(ChromaEngine *e, bool sends) { e->sendsClock.store(sends, std::memory_order_relaxed); keepsTime(e); e->clockCalls.fetch_add(1, std::memory_order_release); }
void chroma_hear_clock(ChromaEngine *e, uint8_t status, uint8_t a, uint8_t b, double seconds) { if (status) e->clockIn.hear(status, a, b, seconds); else e->clockIn.forget(); }
double chroma_clock_tempo(const ChromaEngine *e) { return e->clockIn.tempo(); }

void chroma_render(ChromaEngine *e, float *left, float *right, int frames) { e->render(left, right, frames); }
void chroma_render_at(ChromaEngine *e, float *left, float *right, int frames, double seconds) {
  e->heardFrom = seconds + e->master.delay() - static_cast<double>(e->clock) / e->rate;
  e->render(left, right, frames);
}

void chroma_send_midi(ChromaEngine *e, ChromaMidiMode mode, int channel) { e->midi.set(mode, channel); }
int chroma_take_midi(ChromaEngine *e, ChromaMidi *messages, int most) { return e->midi.take(messages, most); }

int chroma_read(const ChromaEngine *e, ChromaPoint points[CHROMA_POINTS]) {
  for (int i = 0; i < CHROMA_POINTS; i++) {
    const auto &s = e->shown[i];
    points[i] = {s.x.load(std::memory_order_relaxed), s.y.load(std::memory_order_relaxed), s.hz.load(std::memory_order_relaxed), s.shown.load(std::memory_order_relaxed)};
  }
  return e->sounding.load(std::memory_order_relaxed);
}
double chroma_playhead(const ChromaEngine *e) { return e->playhead.load(std::memory_order_relaxed); }
int chroma_loop(ChromaEngine *e, int point, float *xy, int count) {
  if (point < 0 || point >= CHROMA_POINTS || chroma_get(e, CHROMA_SOUND_MODE, 0) != static_cast<double>(SoundMode::landscape)) return 0;
  Settings s;
  for (int k = 0; k < VALUES; k++) s.values[k] = e->shared[k].load(std::memory_order_relaxed);
  const int voices = s.choice(CHROMA_VOICE_COUNT);
  std::shared_ptr<const Loops> loops;
  int w, h;
  { const std::lock_guard lock(e->drawing); loops = e->drawn; w = e->pictureW; h = e->pictureH; }
  if (!loops || point >= voices) return 0;
  const LoopView view = ChromaEngine::viewOf(s, w, h);
  const Loops::Place at{e->shown[point].x.load(std::memory_order_relaxed) * static_cast<float>(w), e->shown[point].y.load(std::memory_order_relaxed) * static_cast<float>(h)}, *loop = loops->of(pathPlace(point, voices));
  for (int k = 0; k < count; k++) {
    const auto [x, y] = view.place(loop[static_cast<ptrdiff_t>(k) * Loops::LENGTH / count], at);
    xy[2 * k] = x / static_cast<float>(w); xy[2 * k + 1] = y / static_cast<float>(h);
  }
  return count;
}
int chroma_step(const ChromaEngine *e) { return e->step.load(std::memory_order_relaxed); }
void chroma_play_step(ChromaEngine *e, int voice, int step) {
  if (voice < 0 || voice > 3 || step < 0 || step >= CHROMA_STEPS) return;
  e->taps.fetch_or(uint64_t{1} << (voice * CHROMA_STEPS + step), std::memory_order_relaxed);
}
void chroma_meter(ChromaEngine *e, float *peak, float *reduction_db) {
  if (peak) *peak = e->peak.exchange(0, std::memory_order_relaxed);
  if (reduction_db) *reduction_db = e->reduction.load(std::memory_order_relaxed);
}
