#include "library.hpp"
#include <algorithm>
#include <cctype>
#include <cmath>
#include <fstream>
#include <functional>
#ifdef _WIN32
#include <windows.h>
#else
#include <dlfcn.h>
#endif

namespace chroma::desktop {
namespace {

std::vector<std::string> split(const std::string &key) {
  std::vector<std::string> parts(1);
  for (const char c : key) if (c == '.') parts.emplace_back(); else parts.back() += c;
  return parts;
}
std::string settingOf(const Parameter &p) { return p.key.substr(0, p.key.find('.')); }

/// For the sliders of a slot of effects ("characterParams"): the parameter that chooses the effect.
const Parameter *chooserOf(const Parameter &p) {
  constexpr std::string_view END = "Params";
  if (p.key.size() <= END.size() || !p.key.ends_with(END)) return nullptr;
  return Parameter::find(p.key.substr(0, p.key.size() - END.size()) + "Effect");
}

/// The engine's numbers by the setting of a patch that they are part of, without those that no patch holds.
const std::map<std::string, std::vector<const Parameter *>> &settings() {
  static const auto all = [] {
    std::map<std::string, std::vector<const Parameter *>> found;
    for (const Parameter &p : Parameter::all())
      if (p.key != "volume" && p.key != "limiterCeiling" && p.key != "scannerTrim" && p.key != "droneTrim") found[settingOf(p)].push_back(&p);
    return found;
  }();
  return all;
}

const Json *found(const Parameter &p, int nth, const Json &fields) {
  // A list in a voice holds its steps: "droneSequencerVoices.pitch" has sixteen in each of four voices.
  std::vector<size_t> places;
  if (p.hasSteps()) places = {static_cast<size_t>(nth / CHROMA_STEPS), static_cast<size_t>(nth % CHROMA_STEPS)};
  else if (p.count > 1) places = {static_cast<size_t>(nth)};
  const Json *at = &fields;
  size_t used = 0;
  for (const std::string &part : split(p.key)) {
    at = at->find(part);
    if (at && at->isList()) {
      if (used >= places.size() || places[used] >= at->list().size()) return nullptr;
      at = &at->list()[places[used++]];
    }
    if (!at) return nullptr;
  }
  return at;
}

std::optional<double> choice(const Parameter &p, const Json &value) {
  std::string name;
  if (value.text()) name = *value.text();
  else if (value.isNumber()) name = std::to_string(std::lround(value.number().value_or(0))); // 64, 128 or 256 rows of a score
  const auto at = std::find(p.choices.begin(), p.choices.end(), name);
  return at == p.choices.end() ? std::nullopt : std::optional(static_cast<double>(at - p.choices.begin()));
}

std::optional<double> valueOf(const Parameter &p, int nth, const Json &fields) {
  if (const Parameter *chooser = chooserOf(p)) {
    // An effect's sliders have names in a patch and numbers in the engine.
    const double effect = valueOf(*chooser, 0, fields).value_or(chooser->usual);
    double usual = 0;
    const char *slider = chroma_effect_slider(p.id, static_cast<int>(effect), nth, &usual);
    if (!slider) return {};
    const Json *group = fields.find(p.key);
    return group ? group->numberAt(slider, usual) : usual;
  }
  const Json *value = found(p, nth, fields);
  if (!value) return {};
  return p.choices.empty() ? value->number() : choice(p, *value);
}

} // namespace

std::optional<std::string> contents(const std::filesystem::path &file, size_t most) {
  std::error_code no;
  const auto size = std::filesystem::file_size(file, no);
  if (no || size > most) return {};
  std::ifstream in(file, std::ios::binary);
  std::string all(static_cast<size_t>(size), '\0');
  if (!in.read(all.data(), static_cast<std::streamsize>(size))) return {};
  return all;
}

std::string Patch::group() const {
  const std::string *mode = fields.textAt("soundMode");
  if (mode && *mode == "landscape") return "Landscape patches";
  if (mode && *mode == "score") return "Score patches";
  if (mode && *mode == "colour") return "Color patches";
  if (const Json *voices = fields.find("voiceMappings"); voices && voices->isList())
    for (const Json &voice : voices->list()) if (voice.isGroup()) for (const auto &[to, from] : voice.group())
      if (from.text() && (*from.text() == "edges" || *from.text() == "texture" || *from.text() == "size")) return "Texture patches";
  const Json *rack = fields.find("rack");
  if (const std::string *model = rack ? rack->textAt("model") : nullptr; model && *model != "none") {
    std::string name = *model;
    name[0] = static_cast<char>(std::toupper(static_cast<unsigned char>(name[0])));
    return "Rack patches, " + name;
  }
  return fields.numberAt("isSequencerEnabled", 0) != 0 ? "Classic patches, in steps" : "Classic patches, free-flowing";
}

const Library &Library::shipped() {
  static const Library library = [] {
    std::filesystem::path code;
#ifdef _WIN32
    HMODULE self = nullptr;
    wchar_t name[MAX_PATH] = {};
    GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT, reinterpret_cast<LPCWSTR>(&contents), &self);
    GetModuleFileNameW(self, name, MAX_PATH);
    code = name;
#else
    Dl_info info{};
    if (dladdr(reinterpret_cast<const void *>(&contents), &info) && info.dli_fname) code = info.dli_fname;
#endif
    return Library(code.parent_path().parent_path() / "Resources"); // Contents/MacOS/x beside Contents/Resources
  }();
  return library;
}

Library::Library(const std::filesystem::path &folder) : start(Json::Group()), folder(folder) {
  const auto read = [&](const char *name) {
    const auto text = contents(folder / name);
    return (text ? Json::read(*text) : std::nullopt).value_or(Json());
  };
  const auto word = [](const Json &from, const char *key) { const std::string *text = from.textAt(key); return text ? *text : std::string(); };

  const Json format = read("patch-format.json"), web = read("patches.json"), app = read("app-patches.json"), droneList = read("drones.json"), effectList = read("effects.json");
  const auto names = [&](const char *key) {
    std::set<std::string, std::less<>> all;
    if (const Json *list = format.find(key)) for (const Json &one : list->list()) if (one.text()) all.insert(*one.text());
    return all;
  };
  version = static_cast<int>(format.numberAt("version", 1));
  plainTrim = format.numberAt("plainTrim", 0);
  known = names("order");
  switches = names("switches");
  for (const auto &[setting, parts] : settings()) {
    if (!known.insert(setting).second) continue;
    own.insert(setting);
    for (const Parameter *p : parts) if (p->isStepped && p->choices.empty() && p->min == 0 && p->max == 1) switches.insert(p->key);
  }
  if (const Json *names = format.find("renamed"); names && names->isGroup()) for (const auto &[was, now] : names->group()) if (now.text()) renamed[was] = *now.text();
  nullable = names("nullable");
  if (const Json *paths = format.find("start")) { formulas[0] = word(*paths, "formulaX"); formulas[1] = word(*paths, "formulaY"); }

  for (const Json *from : {&web, &app}) for (const Json &one : from->list()) {
    const Json *data = one.find("data");
    if (data && data->isGroup() && data->numberAt("playOnMotion", 0) == 0) patches.push_back({word(one, "name"), word(one, "name"), word(one, "description"), one.numberAt("trim", 0), *data});
  }
  for (const Json &one : droneList.list()) {
    const Json *data = one.find("data");
    if (!data) continue;
    if (word(one, "kind") == "start") start = *data;
    else drones.push_back({word(one, "kind"), word(one, "name"), one.numberAt("trim", 0), *data});
  }
  for (const Json &one : effectList.list()) {
    EffectSlot slot{word(one, "name"), {}};
    if (const Json *effects = one.find("effects")) for (const Json &effect : effects->list()) {
      EffectSlot::Effect made{word(effect, "name"), {}};
      if (const Json *sliders = effect.find("sliders")) for (const Json &slider : sliders->list()) if (slider.text()) made.sliders.push_back(*slider.text());
      slot.effects.push_back(std::move(made));
    }
    effects.push_back(std::move(slot));
  }
}

const Patch *Library::patch(std::string_view id) const {
  if (const auto now = renamed.find(id); now != renamed.end()) id = now->second;
  for (const Patch &p : patches) if (p.id == id) return &p;
  return nullptr;
}

std::vector<std::pair<std::string, std::vector<const Patch *>>> Library::grouped() const {
  std::vector<std::pair<std::string, std::vector<const Patch *>>> all;
  for (const char *name : {"Landscape patches", "Score patches", "Color patches", "Texture patches", "Rack patches, Fold", "Rack patches, Ladder", "Rack patches, String", "Rack patches, Bell", "Classic patches, free-flowing", "Classic patches, in steps"}) {
    std::vector<const Patch *> in;
    for (const Patch &p : patches) if (p.group() == name) in.push_back(&p);
    if (!in.empty()) all.emplace_back(name, std::move(in));
  }
  return all;
}

const Drone *Library::drone(const Json &fields) const {
  const std::string *preset = fields.textAt("dronePreset"), *name = preset ? preset : fields.textAt("dronePatch");
  if (name) for (const Drone &d : drones) if (d.name == *name && d.kind == (preset ? "preset" : "scene")) return &d;
  return nullptr;
}

double Library::trimOf(const Json &fields) const {
  const Json *from = fields.find("patchName");
  if (!from) return 0;
  const Patch *shipped = from->text() ? patch(*from->text()) : nullptr;
  return shipped ? shipped->trim : plainTrim;
}

double Library::given(const Parameter &p, int nth, const Json &fields) const {
  if (const auto value = valueOf(p, nth, fields)) return *value;
  return valueOf(p, nth, start).value_or(p.usual);
}

void Library::load(ChromaEngine *engine, const Patch &patch) const {
  chroma_begin(engine);
  for (const auto &[setting, parts] : settings()) for (const Parameter *p : parts) for (int n = 0; n < p->count; n++) chroma_set(engine, p->id, n, given(*p, n, patch.fields));
  const Drone *own = drone(patch.fields);
  chroma_set(engine, CHROMA_SCANNER_TRIM, 0, patch.trim);
  chroma_set(engine, CHROMA_DRONE_TRIM, 0, own ? own->trim : 0);
  for (int axis = 0; axis < 2; axis++) {
    const std::string *path = patch.fields.textAt(axis ? "formulaY" : "formulaX");
    if (!path || !chroma_set_formula(engine, axis, path->c_str(), nullptr, 0)) chroma_set_formula(engine, axis, formulas[axis].c_str(), nullptr, 0);
  }
  chroma_end(engine, true);
}

Patch Library::now(const ChromaEngine *engine, const Patch &patch) const {
  const auto isMoved = [&](const Parameter &p) {
    for (int n = 0; n < p.count; n++) if (chroma_get(engine, p.id, n) != std::clamp(given(p, n, patch.fields), p.min, p.max)) return true;
    return false;
  };
  const auto word = [&](const Parameter &p, int n) -> Json {
    const double v = chroma_get(engine, p.id, n);
    if (switches.contains(p.key)) return v >= 0.5;
    if (p.choices.empty()) return v;
    const std::string &name = p.choices[static_cast<size_t>(v)];
    if (std::all_of(name.begin(), name.end(), [](unsigned char c) { return std::isdigit(c); })) return std::stoi(name); // 64, 128 or 256 rows of a score
    return name;
  };
  // `at` is what is left of the parameter's name: "droneVoices.adsr.attack" is in each of the drone's voices, and
  // "rack.cables.from" in each of the Rack's cables. The last of "droneSequencerVoices.pitch" is a list, of the voice's steps.
  const std::function<void(const Parameter &, const std::vector<std::string> &, size_t, int, Json &)> put =
    [&](const Parameter &p, const std::vector<std::string> &path, size_t at, int voice, Json &into) {
      if (p.count > 1 && voice < 0 && !(at < path.size() && path[at] == "cables")) {
        Json::List &list = into.asList();
        list.resize(static_cast<size_t>(p.lists()));
        for (int v = 0; v < p.lists(); v++) put(p, path, at, v, list[static_cast<size_t>(v)]);
      } else if (at < path.size()) put(p, path, at + 1, voice, into.asGroup()[path[at]]);
      else if (p.hasSteps()) {
        Json::List steps;
        for (int s = 0; s < CHROMA_STEPS; s++) steps.push_back(word(p, voice * CHROMA_STEPS + s));
        into = std::move(steps);
      } else into = word(p, std::max(0, voice));
    };

  Patch made = patch;
  Json::Group &fields = made.fields.asGroup();
  for (const auto &[setting, parts] : settings()) {
    const Parameter *chooser = chooserOf(*parts.front());
    const bool hasOther = chooser && isMoved(*chooser); // another effect has other sliders: the last one's go
    // What only the app has is written once it is used, as there.
    if ((fields.contains(setting) || own.contains(setting)) && !hasOther && std::none_of(parts.begin(), parts.end(), [&](const Parameter *p) { return isMoved(*p); })) continue;
    Json &value = fields[setting];
    if (chooser) {
      if (hasOther) value = Json(Json::Group());
      const Parameter &p = *parts.front();
      value.asGroup();
      for (int n = 0; n < p.count; n++) if (const char *slider = chroma_effect_slider(p.id, static_cast<int>(chroma_get(engine, chooser->id, 0)), n, nullptr)) value.asGroup()[slider] = chroma_get(engine, p.id, n);
      continue;
    }
    for (const Parameter *p : parts) put(*p, split(p->key), 1, -1, value);
    if (setting == "droneSequencerVoices") { // the web's grid has a name for each voice, and takes none without
      int n = 0;
      for (Json &voice : value.asList()) { n++; if (!voice.find("name")) voice.asGroup()["name"] = "Voice " + std::to_string(n); }
    }
    if (setting == "rack" && value.textAt("model") && *value.textAt("model") == "none") { value = Json(); continue; } // the Classic oscillators
    if (setting == "rack" || setting.ends_with("Rack")) {
      Json::List &cables = value.asGroup()["cables"].asList();
      std::erase_if(cables, [](const Json &cable) { return cable.numberAt("amount", 0) == 0; });
      if (cables.empty()) value.asGroup().erase("cables");
    }
  }
  return made;
}

Patch Library::keepingDrone(const Patch &next, const Patch &playing) const {
  if (!patch(next.id)) return next;
  Patch made = next;
  for (const auto &[key, value] : playing.fields.group()) {
    if (key == "isDroneEnabled" || key == "isDroneSequencerEnabled") continue;
    if (key.find("drone") != std::string::npos || key.find("Drone") != std::string::npos) made.fields.asGroup()[key] = value;
  }
  return made;
}

Json Library::clean(const Json &fields) const {
  Json made = Json(Json::Group());
  for (const auto &[key, value] : fields.group()) {
    if (!known.contains(key) || (value.isNull() && !nullable.contains(key))) continue;
    if (key == "formulaX" || key == "formulaY") { if (!value.text() || value.text()->size() > 2000 || !chroma_is_formula(value.text()->c_str())) continue; }
    made.asGroup()[key] = value;
  }
  return made;
}

} // namespace chroma::desktop
