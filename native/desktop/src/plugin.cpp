// The plug-in as a CLAP, from which clap-wrapper makes the VST3 and the Audio Unit. It only passes on: the sound and the
// song are in instrument.cpp, the window is in window.cpp.
#include "window.hpp"
#include <clap/clap.h>
#include <clapwrapper/auv2.h>
#include <algorithm>
#include <cmath>
#include <cstring>

namespace chroma::desktop {
namespace {

constexpr const char *ID = "org.omnibrains.chromesthesia.desktop"; // for good: songs hold it
constexpr const char *FEATURES[] = {CLAP_PLUGIN_FEATURE_INSTRUMENT, CLAP_PLUGIN_FEATURE_SYNTHESIZER, CLAP_PLUGIN_FEATURE_STEREO, nullptr};
const clap_plugin_descriptor ABOUT = {CLAP_VERSION_INIT, ID, "Chromesthesia Desktop", "OmniBrains", "https://omnibrains.org", "", "", CHROMA_DESKTOP_VERSION, "Plays a picture", FEATURES};

void copy(char *to, size_t size, std::string_view from) {
  size_t length = std::min(size - 1, from.size());
  while (length < from.size() && length > 0 && (static_cast<unsigned char>(from[length]) & 0xc0) == 0x80) length--; // no half of a letter
  std::memcpy(to, from.data(), length);
  to[length] = 0;
}

struct Plugin {
  clap_plugin plugin{};
  const clap_host *host;
  const clap_host_params *hostParams = nullptr;
  const clap_host_state *hostState = nullptr;
  std::unique_ptr<Instrument> instrument;
  std::unique_ptr<Window> window; // stays when the host closes it, on the page it was on
  std::unique_ptr<View> view;

  explicit Plugin(const clap_host *host) : host(host) {}
  static Plugin &of(const clap_plugin *plugin) { return *static_cast<Plugin *>(plugin->plugin_data); }

  bool init() {
    hostParams = static_cast<const clap_host_params *>(host->get_extension(host, CLAP_EXT_PARAMS));
    hostState = static_cast<const clap_host_state *>(host->get_extension(host, CLAP_EXT_STATE));
    instrument = std::make_unique<Instrument>();
    window = std::make_unique<Window>(*instrument);
    instrument->onChange = [this](bool all) {
      if (all && hostParams) hostParams->rescan(host, CLAP_PARAM_RESCAN_VALUES);
      if (hostState) hostState->mark_dirty(host);
    };
    instrument->onEdit = [this] { if (hostParams) hostParams->request_flush(host); };
    return true;
  }

  // ---------- The audio thread ----------

  void take(const clap_event_header *event) {
    if (event->space_id != CLAP_CORE_EVENT_SPACE_ID) return;
    ChromaEngine *engine = instrument->engine();
    const auto note = [&](uint8_t status) {
      const auto *e = reinterpret_cast<const clap_event_note *>(event);
      if (e->key < 0) { if (status == 0x80) chroma_midi(engine, 0xb0, 123, 0); return; } // all of them
      chroma_midi(engine, status, static_cast<uint8_t>(e->key & 127), status == 0x90 ? static_cast<uint8_t>(std::clamp(std::lround(e->velocity * 127), 1l, 127l)) : 0);
    };
    switch (event->type) {
      case CLAP_EVENT_NOTE_ON: note(0x90); break;
      case CLAP_EVENT_NOTE_OFF: case CLAP_EVENT_NOTE_CHOKE: note(0x80); break;
      case CLAP_EVENT_MIDI: {
        const auto *e = reinterpret_cast<const clap_event_midi *>(event);
        chroma_midi(engine, e->data[0], e->data[1], e->data[2]);
        break;
      }
      case CLAP_EVENT_PARAM_VALUE: {
        const auto *e = reinterpret_cast<const clap_event_param_value *>(event);
        instrument->hostMoves(e->param_id, e->value);
        break;
      }
      case CLAP_EVENT_TRANSPORT: tell(reinterpret_cast<const clap_event_transport *>(event)); break;
      default: break;
    }
  }

  void tell(const clap_event_transport *song) {
    const bool hasTempo = song && song->flags & CLAP_TRANSPORT_HAS_TEMPO, hasBeat = song && song->flags & CLAP_TRANSPORT_HAS_BEATS_TIMELINE;
    chroma_song(instrument->engine(), hasTempo ? song->tempo : 0, hasBeat ? static_cast<double>(song->song_pos_beats) / CLAP_BEATTIME_FACTOR : NAN, song && song->flags & CLAP_TRANSPORT_IS_PLAYING);
  }

  /// What was done in the window goes to the host, which may record it.
  void handOver(const clap_output_events *out) {
    while (const Edit *edit = instrument->edits.next()) {
      bool isTaken = false;
      if (edit->kind == Edit::Kind::value) {
        clap_event_param_value e{};
        e.header = {sizeof e, 0, CLAP_CORE_EVENT_SPACE_ID, CLAP_EVENT_PARAM_VALUE, 0};
        e.param_id = edit->address;
        e.note_id = e.port_index = e.channel = e.key = -1;
        e.value = edit->value;
        isTaken = out->try_push(out, &e.header);
      } else {
        clap_event_param_gesture e{};
        e.header = {sizeof e, 0, CLAP_CORE_EVENT_SPACE_ID, static_cast<uint16_t>(edit->kind == Edit::Kind::begin ? CLAP_EVENT_PARAM_GESTURE_BEGIN : CLAP_EVENT_PARAM_GESTURE_END), 0};
        e.param_id = edit->address;
        isTaken = out->try_push(out, &e.header);
      }
      if (!isTaken) return; // it is full: the rest with the next block
      instrument->edits.took();
    }
  }

  clap_process_status process(const clap_process *work) {
    if (work->audio_outputs_count < 1 || work->audio_outputs[0].channel_count < 2 || !work->audio_outputs[0].data32) return CLAP_PROCESS_ERROR;
    float *left = work->audio_outputs[0].data32[0], *right = work->audio_outputs[0].data32[1];
    tell(work->transport);
    const uint32_t frames = work->frames_count, count = work->in_events ? work->in_events->size(work->in_events) : 0;
    uint32_t at = 0;
    for (uint32_t n = 0; n < count; n++) {
      const clap_event_header *event = work->in_events->get(work->in_events, n);
      const uint32_t when = std::clamp(event->time, at, frames);
      if (when > at) { instrument->render(left + at, right + at, static_cast<int>(when - at)); at = when; }
      take(event);
    }
    if (at < frames) instrument->render(left + at, right + at, static_cast<int>(frames - at));
    work->audio_outputs[0].constant_mask = 0;
    if (work->out_events) handOver(work->out_events);
    return CLAP_PROCESS_CONTINUE;
  }
};

// ---------- What the host asks ----------

const clap_plugin_audio_ports AUDIO = {
  [](const clap_plugin *, bool isInput) -> uint32_t { return isInput ? 0 : 1; },
  [](const clap_plugin *, uint32_t n, bool isInput, clap_audio_port_info *info) {
    if (isInput || n) return false;
    *info = {};
    copy(info->name, sizeof info->name, "Main");
    info->flags = CLAP_AUDIO_PORT_IS_MAIN;
    info->channel_count = 2;
    info->port_type = CLAP_PORT_STEREO;
    info->in_place_pair = CLAP_INVALID_ID;
    return true;
  }};

const clap_plugin_note_ports NOTES = {
  [](const clap_plugin *, bool isInput) -> uint32_t { return isInput ? 1 : 0; },
  [](const clap_plugin *, uint32_t n, bool isInput, clap_note_port_info *info) {
    if (!isInput || n) return false;
    *info = {};
    info->supported_dialects = CLAP_NOTE_DIALECT_CLAP | CLAP_NOTE_DIALECT_MIDI;
    info->preferred_dialect = CLAP_NOTE_DIALECT_MIDI;
    copy(info->name, sizeof info->name, "Keys");
    return true;
  }};

const clap_plugin_params PARAMS = {
  [](const clap_plugin *) { return static_cast<uint32_t>(Control::all().size()); },
  [](const clap_plugin *, uint32_t n, clap_param_info *info) {
    if (n >= Control::all().size()) return false;
    const Control &c = Control::all()[n];
    *info = {};
    info->id = c.address();
    info->flags = CLAP_PARAM_IS_AUTOMATABLE | (c.isStepped() ? CLAP_PARAM_IS_STEPPED : 0u) | (!c.words.empty() && !c.isSwitch() ? CLAP_PARAM_IS_ENUM : 0u);
    copy(info->name, sizeof info->name, c.name);
    copy(info->module, sizeof info->module, c.group);
    info->min_value = c.min;
    info->max_value = c.max;
    info->default_value = c.usual();
    return true;
  },
  [](const clap_plugin *plugin, clap_id id, double *value) {
    const Control *c = Control::find(id);
    if (c) *value = c->value(Plugin::of(plugin).instrument->engine());
    return c != nullptr;
  },
  [](const clap_plugin *, clap_id id, double value, char *text, uint32_t size) {
    const Control *c = Control::find(id);
    if (c && size) copy(text, size, c->said(value));
    return c && size;
  },
  [](const clap_plugin *, clap_id id, const char *text, double *value) {
    const Control *c = Control::find(id);
    if (!c) return false;
    for (size_t n = 0; n < c->words.size(); n++) if (c->words[n] == text) { *value = static_cast<double>(n); return true; }
    if (!c->words.empty()) return false;
    const std::string words = text;
    const size_t end = words.find_first_not_of("+-.0123456789 ");
    const auto number = Json::read(words.substr(words.starts_with('+') ? 1 : 0, end == std::string::npos ? end : end - (words.starts_with('+') ? 1 : 0)));
    if (!number || !number->isNumber()) return false;
    const std::string_view unit = end == std::string::npos ? std::string_view() : std::string_view(words).substr(end);
    *value = std::clamp(*number->number() / (c->unit == Control::Unit::percent ? 100 : unit == "ms" ? 1000 : 1), c->min, c->max);
    return true;
  },
  [](const clap_plugin *plugin, const clap_input_events *in, const clap_output_events *out) {
    Plugin &self = Plugin::of(plugin);
    for (uint32_t n = 0; in && n < in->size(in); n++) self.take(in->get(in, n));
    if (out) self.handOver(out);
  }};

// Logic knows a control by its place in the list as well as by its id, so the list keeps its order and grows at its end.
const clap_plugin_auv2_param_ordering ORDER = {[](const clap_plugin *, size_t *order, size_t count) {
  if (count != Control::all().size()) return false;
  for (size_t n = 0; n < count; n++) order[n] = n;
  return true;
}};

const clap_plugin_state STATE = {
  [](const clap_plugin *plugin, const clap_ostream *to) {
    const std::string song = Plugin::of(plugin).instrument->save();
    for (size_t at = 0; at < song.size();) {
      const int64_t took = to->write(to, song.data() + at, song.size() - at);
      if (took <= 0) return false;
      at += static_cast<size_t>(took);
    }
    return true;
  },
  [](const clap_plugin *plugin, const clap_istream *from) {
    std::string song;
    char part[65536];
    for (;;) {
      const int64_t came = from->read(from, part, sizeof part);
      if (came < 0) return false;
      if (came == 0) break;
      song.append(part, static_cast<size_t>(came));
      if (song.size() > 64u << 20) return false;
    }
    return Plugin::of(plugin).instrument->restore(song);
  }};

const clap_plugin_latency LATENCY = {[](const clap_plugin *plugin) { return static_cast<uint32_t>(std::lround(chroma_bus_delay(Plugin::of(plugin).instrument->engine()) * Plugin::of(plugin).instrument->sampleRate())); }};
/// The longest effects ring for about 11 s after a key.
const clap_plugin_tail TAIL = {[](const clap_plugin *) -> uint32_t { return 576000; }};

[[maybe_unused]] const clap_plugin_gui GUI = {
  [](const clap_plugin *, const char *api, bool isFloating) { return !isFloating && !std::strcmp(api, CLAP_WINDOW_API_COCOA); },
  [](const clap_plugin *, const char **api, bool *isFloating) { *api = CLAP_WINDOW_API_COCOA; *isFloating = false; return true; },
  [](const clap_plugin *plugin, const char *, bool) { Plugin &self = Plugin::of(plugin); self.view = makeView(*self.window); return self.view != nullptr; },
  [](const clap_plugin *plugin) { Plugin::of(plugin).view.reset(); },
  [](const clap_plugin *, double) { return false; }, // a Mac's points are the window's
  [](const clap_plugin *plugin, uint32_t *w, uint32_t *h) {
    const Window &window = *Plugin::of(plugin).window;
    *w = static_cast<uint32_t>(window.width());
    *h = static_cast<uint32_t>(window.height());
    return true;
  },
  [](const clap_plugin *) { return true; },
  [](const clap_plugin *, clap_gui_resize_hints *hints) { *hints = {true, true, false, 0, 0}; return true; },
  [](const clap_plugin *, uint32_t *w, uint32_t *h) {
    *w = std::clamp(*w, static_cast<uint32_t>(Window::LEAST_W), static_cast<uint32_t>(Window::MOST_W));
    *h = std::clamp(*h, static_cast<uint32_t>(Window::LEAST_H), static_cast<uint32_t>(Window::MOST_H));
    return true;
  },
  [](const clap_plugin *plugin, uint32_t w, uint32_t h) {
    Plugin &self = Plugin::of(plugin);
    self.window->size(w, h);
    if (self.view) self.view->size(self.window->width(), self.window->height());
    return true;
  },
  [](const clap_plugin *plugin, const clap_window *parent) { Plugin &self = Plugin::of(plugin); return self.view && self.view->attach(parent->ptr); },
  [](const clap_plugin *, const clap_window *) { return false; },
  [](const clap_plugin *, const char *) {},
  [](const clap_plugin *plugin) { Plugin &self = Plugin::of(plugin); if (self.view) self.view->show(true); return self.view != nullptr; },
  [](const clap_plugin *plugin) { Plugin &self = Plugin::of(plugin); if (self.view) self.view->show(false); return self.view != nullptr; }};

const void *extension(const clap_plugin *, const char *id) {
  const auto is = [&](const char *other) { return !std::strcmp(id, other); };
  if (is(CLAP_EXT_AUDIO_PORTS)) return &AUDIO;
  if (is(CLAP_EXT_NOTE_PORTS)) return &NOTES;
  if (is(CLAP_EXT_PARAMS)) return &PARAMS;
  if (is(CLAP_EXT_STATE)) return &STATE;
  if (is(CLAP_EXT_LATENCY)) return &LATENCY;
  if (is(CLAP_EXT_TAIL)) return &TAIL;
  if (is(CLAP_PLUGIN_AUV2_PARAM_ORDERING)) return &ORDER;
#ifdef __APPLE__
  if (is(CLAP_EXT_GUI)) return &GUI;
#endif
  return nullptr;
}

const clap_plugin *create(const clap_plugin_factory *, const clap_host *host, const char *id) {
  if (std::strcmp(id, ID)) return nullptr;
  auto *self = new Plugin(host);
  clap_plugin &p = self->plugin;
  p.desc = &ABOUT;
  p.plugin_data = self;
  p.init = [](const clap_plugin *plugin) { return Plugin::of(plugin).init(); };
  p.destroy = [](const clap_plugin *plugin) { delete &Plugin::of(plugin); };
  p.activate = [](const clap_plugin *plugin, double rate, uint32_t, uint32_t) { Plugin::of(plugin).instrument->prepare(rate); return true; };
  p.deactivate = [](const clap_plugin *plugin) { Plugin::of(plugin).instrument->stop(); };
  p.start_processing = [](const clap_plugin *) { return true; };
  p.stop_processing = [](const clap_plugin *) {};
  p.reset = [](const clap_plugin *plugin) { chroma_midi(Plugin::of(plugin).instrument->engine(), 0xb0, 120, 0); };
  p.process = [](const clap_plugin *plugin, const clap_process *work) { return Plugin::of(plugin).process(work); };
  p.get_extension = extension;
  p.on_main_thread = [](const clap_plugin *) {};
  return &p;
}

const clap_plugin_factory FACTORY = {
  [](const clap_plugin_factory *) -> uint32_t { return 1; },
  [](const clap_plugin_factory *, uint32_t n) { return n ? nullptr : &ABOUT; },
  create};
// The app's own Audio Unit is aumu Chrm OmBr: this one stands beside it.
const clap_plugin_factory_as_auv2 AU = {"OmBr", "OmniBrains", [](const clap_plugin_factory_as_auv2 *, uint32_t n, clap_plugin_info_as_auv2_t *info) {
  if (n) return false;
  copy(info->au_type, sizeof info->au_type, "aumu");
  copy(info->au_subt, sizeof info->au_subt, "ChrD");
  return true;
}};

} // namespace
} // namespace chroma::desktop

extern "C" CLAP_EXPORT const clap_plugin_entry clap_entry = {
  CLAP_VERSION_INIT,
  [](const char *) { return true; },
  [] {},
  [](const char *id) -> const void * {
    if (!std::strcmp(id, CLAP_PLUGIN_FACTORY_ID)) return &chroma::desktop::FACTORY;
    if (!std::strcmp(id, CLAP_PLUGIN_FACTORY_INFO_AUV2)) return &chroma::desktop::AU;
    return nullptr;
  }};
