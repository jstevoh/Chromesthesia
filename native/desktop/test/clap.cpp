// A small host for the plug-in as a CLAP, which is what the VST3 and the Audio Unit wrap:
//   chroma-clap-test <the .clap's code>
#include <algorithm>
#include <cstdint>
#include <clap/clap.h>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <dlfcn.h>
#include <map>
#include <string>
#include <vector>

static int fails = 0;
static void need(bool isRight, const std::string &what) { if (!isRight) { fails++; std::fprintf(stderr, "FAIL  %s\n", what.c_str()); } }

static int rescans = 0;
static const clap_host_params HOST_PARAMS = {[](const clap_host *, clap_param_rescan_flags) { rescans++; }, [](const clap_host *, clap_id, clap_param_clear_flags) {}, [](const clap_host *) {}};
static const clap_host_state HOST_STATE = {[](const clap_host *) {}};
static const clap_host HOST = {CLAP_VERSION_INIT, nullptr, "Test", "", "", "1", [](const clap_host *, const char *id) -> const void * {
  return !std::strcmp(id, CLAP_EXT_PARAMS) ? static_cast<const void *>(&HOST_PARAMS) : !std::strcmp(id, CLAP_EXT_STATE) ? &HOST_STATE : nullptr;
}, [](const clap_host *) {}, [](const clap_host *) {}, [](const clap_host *) {}};

union Event { clap_event_header header; clap_event_note note; clap_event_midi midi; clap_event_param_value value; };
struct Song { double tempo = 0, beat = 0; bool isMoving = false; };

struct Tried {
  const clap_plugin *it;
  explicit Tried(const clap_plugin_factory *factory) : it(factory->create_plugin(factory, &HOST, factory->get_plugin_descriptor(factory, 0)->id)) { need(it && it->init(it), "it does not begin"); }
  ~Tried() { it->destroy(it); }
  template <typename T> const T *ask(const char *id) const { return static_cast<const T *>(it->get_extension(it, id)); }

  /// Events at their samples; the song goes on from buffer to buffer.
  std::vector<float> play(int samples, std::vector<Event> events, Song song = {}, uint32_t block = 256, double rate = 48000) {
    std::vector<float> all, left(block), right(block);
    it->activate(it, rate, 1, block);
    it->start_processing(it);
    for (int at = 0; at < samples; at += static_cast<int>(block)) {
      std::vector<Event> now;
      for (Event e : events) if (static_cast<int>(e.header.time) >= at && static_cast<int>(e.header.time) < at + static_cast<int>(block)) { e.header.time -= static_cast<uint32_t>(at); now.push_back(e); }
      const clap_input_events in = {&now, [](const clap_input_events *l) { return static_cast<uint32_t>(static_cast<std::vector<Event> *>(l->ctx)->size()); }, [](const clap_input_events *l, uint32_t n) -> const clap_event_header * { return &(*static_cast<std::vector<Event> *>(l->ctx))[n].header; }};
      const clap_output_events out = {nullptr, [](const clap_output_events *, const clap_event_header *) { return true; }};
      clap_event_transport transport{};
      transport.header = {sizeof transport, 0, CLAP_CORE_EVENT_SPACE_ID, CLAP_EVENT_TRANSPORT, 0};
      if (song.tempo > 0) {
        transport.flags = CLAP_TRANSPORT_HAS_TEMPO | CLAP_TRANSPORT_HAS_BEATS_TIMELINE | (song.isMoving ? CLAP_TRANSPORT_IS_PLAYING : 0u);
        transport.tempo = song.tempo;
        transport.song_pos_beats = static_cast<clap_beattime>(std::llround((song.beat + (song.isMoving ? at / rate * song.tempo / 60 : 0)) * CLAP_BEATTIME_FACTOR));
      }
      float *sides[] = {left.data(), right.data()};
      clap_audio_buffer buffer{sides, nullptr, 2, 0, 0};
      const clap_process work = {-1, block, &transport, nullptr, &buffer, 0, 1, &in, &out};
      if (it->process(it, &work) == CLAP_PROCESS_ERROR) { need(false, "it does not play"); break; }
      for (uint32_t k = 0; k < block; k++) { all.push_back(left[k]); all.push_back(right[k]); }
    }
    it->stop_processing(it);
    it->deactivate(it);
    return all;
  }
  std::string save() const {
    std::string all;
    const clap_ostream to = {&all, [](const clap_ostream *s, const void *data, uint64_t size) -> int64_t { const auto part = std::min<uint64_t>(size, 1000); static_cast<std::string *>(s->ctx)->append(static_cast<const char *>(data), part); return static_cast<int64_t>(part); }};
    need(ask<clap_plugin_state>(CLAP_EXT_STATE)->save(it, &to), "a song is not saved");
    return all;
  }
  bool open(const std::string &song) const {
    struct From { const std::string *all; size_t at; } from{&song, 0};
    const clap_istream in = {&from, [](const clap_istream *s, void *data, uint64_t size) -> int64_t { auto *f = static_cast<From *>(s->ctx); const auto part = std::min<uint64_t>({size, 777, f->all->size() - f->at}); std::memcpy(data, f->all->data() + f->at, part); f->at += part; return static_cast<int64_t>(part); }};
    return ask<clap_plugin_state>(CLAP_EXT_STATE)->load(it, &in);
  }
};

static Event key(uint32_t time, bool isDown, int note) { Event e{}; e.note = {{sizeof(clap_event_note), time, CLAP_CORE_EVENT_SPACE_ID, static_cast<uint16_t>(isDown ? CLAP_EVENT_NOTE_ON : CLAP_EVENT_NOTE_OFF), 0}, -1, 0, 0, static_cast<int16_t>(note), 0.8}; return e; }
static Event move(uint32_t time, clap_id id, double value) { Event e{}; e.value = {{sizeof(clap_event_param_value), time, CLAP_CORE_EVENT_SPACE_ID, CLAP_EVENT_PARAM_VALUE, 0}, id, nullptr, -1, -1, -1, -1, value}; return e; }
static double loud(const std::vector<float> &x, double from, double to) { double sum = 0; size_t n = 0; for (size_t k = static_cast<size_t>(from * 96000); k < static_cast<size_t>(to * 96000) && k < x.size(); k++, n++) sum += x[k] * x[k]; return 20 * std::log10(std::sqrt(sum / static_cast<double>(n ? n : 1)) + 1e-12); }

int main(int count, char **words) {
  void *code = count > 1 ? dlopen(words[1], RTLD_NOW | RTLD_LOCAL) : nullptr;
  if (!code) { std::fprintf(stderr, "FAIL  %s\n", dlerror()); return 1; }
  const auto *entry = static_cast<const clap_plugin_entry *>(dlsym(code, "clap_entry"));
  entry->init(words[1]);
  const auto *factory = static_cast<const clap_plugin_factory *>(entry->get_factory(CLAP_PLUGIN_FACTORY_ID));
  {
    Tried a(factory);
    const auto *params = a.ask<clap_plugin_params>(CLAP_EXT_PARAMS);
    std::map<std::string, clap_param_info> named;
    for (uint32_t n = 0; n < params->count(a.it); n++) {
      clap_param_info info;
      double value = 0, back = 0;
      char text[100];
      need(params->get_info(a.it, n, &info) && params->get_value(a.it, info.id, &value) && value >= info.min_value && value <= info.max_value, "a control is outside its own range");
      named[info.name] = info;
      need(params->value_to_text(a.it, info.id, value, text, sizeof text) && params->text_to_value(a.it, info.id, text, &back) && std::fabs(back - value) <= (info.max_value - info.min_value) * 0.01, std::string(info.name) + " does not read what it writes: " + text);
    }
    need(named.size() == params->count(a.it) && named.size() > 100, "two controls have one name");

    const int S = 48000;
    const auto x = a.play(12 * S, {key(S / 2, true, 60), key(S * 3 / 2, false, 60)});
    need(loud(x, 0, 0.5) < -100, "it sounds before a key: " + std::to_string(loud(x, 0, 0.5)) + " dB");
    need(loud(x, 0.6, 1.5) > -50, "it is silent with a key: " + std::to_string(loud(x, 0.6, 1.5)) + " dB");
    need(loud(x, 11.5, 12) < -90, "it does not stop after the key");
    need(a.play(12 * S, {key(S / 2, true, 60), key(S * 3 / 2, false, 60)}) == x, "a second bounce is another");
    std::printf("ok    keys: %.0f dB before, %.0f held, %.0f after\n", loud(x, 0, 0.5), loud(x, 0.6, 1.5), loud(x, 11.5, 12));

    // Automation is heard from its sample on, whatever the buffers.
    const clap_id volume = named["Volume"].id, bright = named["Brightness"].id;
    const std::vector<Event> score = {key(0, true, 57), move(20000, bright, 300), move(48000, volume, 0)};
    Tried c(factory), d(factory); // each from the start: what a host moved stays moved
    const auto small = c.play(2 * S, score, {}, 64), large = d.play(2 * S, score, {}, 2048);
    size_t apart = 0;
    double worst = 0;
    for (size_t k = 0; k < std::min(small.size(), large.size()); k++) { const double d = std::fabs(small[k] - large[k]); apart += d > 0; worst = std::max(worst, d); }
    need(worst < 1e-5, "automation is heard otherwise with other buffers: " + std::to_string(worst));
    need(loud(small, 0.5, 1) > -50 && loud(small, 1.5, 2) < -80, "automation of the volume does nothing");
    std::printf("ok    automation: %zu samples differ between buffers of 64 and 2048, at most %.1e\n", apart, worst);

    // Saved with the song, and the host is told to look again.
    Tried b(factory);
    const std::string song = c.save();
    rescans = 0;
    need(b.open(song) && rescans == 1 && b.save() == song, "a song is another once it is opened");
    need(!b.open("nothing"), "what is no song is opened");
    double value = 1;
    params->get_value(b.it, volume, &value);
    need(value == 0, "a control moved by the host is not saved");
    std::printf("ok    song: %zu bytes, the same after it is opened\n", song.size());
  }
  {
    // The drone's sequencer with the song: its steps are the song's.
    const auto steps = [&](Song song, bool follows) {
      Tried a(factory);
      std::string text = a.save();
      const auto put = [&](const std::string &from, const std::string &to) { const size_t at = text.find(from); need(at != std::string::npos, "the song has no " + from); if (at != std::string::npos) text.replace(at, from.size(), to); };
      put("\"chromesthesia-plays\":1", "\"chromesthesia-plays\":2");
      if (!follows) put("\"chromesthesia-tempo\":true", "\"chromesthesia-tempo\":false");
      std::string off = "\"steps\":[", on = off;
      for (int k = 0; k < 16; k++) { off += k ? ",false" : "false"; on += k ? ",true" : "true"; }
      put(off + "]", on + "]"); // of its first voice
      a.open(text);
      std::map<std::string, clap_id> id;
      const auto *params = a.ask<clap_plugin_params>(CLAP_EXT_PARAMS);
      for (uint32_t n = 0; n < params->count(a.it); n++) { clap_param_info info; params->get_info(a.it, n, &info); id[info.name] = info.id; }
      const auto x = a.play(4 * 48000, {move(0, id["Scanner"], 0), move(0, id["Drone"], 0), move(0, id["Sequencer"], 1), move(0, id["Sequencer with the tempo"], 1)}, song, 128);
      // How much the loudness rises, 200 times a second, and which beat of sixteenths that has most of.
      std::vector<double> rises;
      double before = -100;
      for (size_t k = 48000; k + 480 < x.size(); k += 480) {
        double sum = 0;
        for (size_t j = 0; j < 480; j++) sum += x[k + j] * x[k + j];
        const double level = std::max(-70., 10 * std::log10(sum / 480 + 1e-12));
        rises.push_back(std::max(0., level - before));
        before = level;
      }
      double best = 0, tempo = 0;
      for (double bpm = 80; bpm < 160; bpm += 0.25) {
        double all = 0;
        for (int times = 1; times <= 3; times++) {
          double re = 0, im = 0;
          for (size_t k = 1; k < rises.size(); k++) { const double turn = 2 * M_PI * times * bpm / 15 * static_cast<double>(k) / 200; re += rises[k] * std::cos(turn); im += rises[k] * std::sin(turn); }
          all += std::hypot(re, im);
        }
        if (all > best) { best = all; tempo = bpm; }
      }
      need(loud(x, 1, 4) > -70, "it is silent while the song plays");
      return tempo;
    };
    const double a = steps({97, 0, true}, true), b = steps({131, 0, true}, true), alone = steps({131, 0, true}, false);
    need(std::fabs(a - 97) <= 1 && std::fabs(b - 131) <= 1, "with songs of 97 and 131 BPM the steps are at " + std::to_string(a) + " and " + std::to_string(b));
    need(std::fabs(alone - 131) > 5, "it follows a song it was told not to");
    Tried still(factory);
    std::string text = still.save();
    text.replace(text.find("\"chromesthesia-plays\":1"), 23, "\"chromesthesia-plays\":2");
    still.open(text);
    need(loud(still.play(48000, {}, {120, 0, false}), 0, 1) < -100, "it sounds while the song stands");
    std::printf("ok    tempo: steps at %.2f and %.2f BPM in songs of 97 and 131, and at %.2f when it doesn't follow\n", a, b, alone);
  }
  entry->deinit();
  return fails ? 1 : 0;
}
