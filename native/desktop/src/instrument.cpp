#include "instrument.hpp"
#include <algorithm>
#include <cmath>

namespace chroma::desktop {
namespace {
constexpr int SCAN_W = 320, SCAN_H = 180; // the size the web scans at, whatever the picture's
constexpr int SHOWN_W = 1600, SHOWN_H = 1000;
constexpr size_t MOST_BYTES = 16u << 20; // larger than any that this writes

std::string cleanName(const std::string &name) {
  std::string made;
  for (const char c : name.substr(0, 200)) made += static_cast<unsigned char>(c) < 0x20 || c == 0x7f ? ' ' : c;
  while (!made.empty() && (static_cast<unsigned char>(made.back()) & 0xc0) == 0x80 && name.size() > 200) made.pop_back(); // no half of a letter
  return made;
}
} // namespace

Instrument::Instrument(const Library &library) : library(library), core(chroma_create(rate)) {
  const Patch first = library.patches.empty() ? Patch{"Chromesthesia", "Chromesthesia", "", 0, Json(Json::Group())} : library.patches.front();
  start(first, first);
  showDemo("lake");
  setPlaying({});
}
Instrument::~Instrument() { chroma_destroy(core); }

void Instrument::prepare(double newRate) {
  if (newRate != rate || hasRendered.exchange(false)) {
    ChromaEngine *next = chroma_create(newRate);
    const Patch now = library.now(core, sound);
    library.load(next, now);
    chroma_begin(next);
    for (const Parameter &p : Parameter::all()) for (int n = 0; n < p.count; n++) chroma_set(next, p.id, n, chroma_get(core, p.id, n));
    chroma_end(next, true);
    chroma_destroy(core); // the audio thread is not in it: the host says so by calling this
    core = next;
    rate = newRate;
    chroma_host(core, how.plays, how.keysPick, how.followsTempo);
    if (shown) give(*shown);
  }
  isOn = true;
  chroma_set_playing(core, true);
}
void Instrument::stop() {
  isOn = false;
  chroma_set_playing(core, false);
}

void Instrument::hostMoves(uint32_t address, double value) {
  if (held.load(std::memory_order_relaxed) == address + 1) return;
  if (const Control *control = Control::find(address)) control->move(core, value);
}

void Instrument::tell() { if (onChange) onChange(true); }

void Instrument::start(Patch patch, Patch withChanges) {
  library.load(core, withChanges);
  loaded = std::move(patch);
  sound = std::move(withChanges);
}

bool Instrument::isChanged() const {
  const Json now = library.now(core, sound).fields, was = loaded.fields;
  for (const auto &[key, value] : now.group()) {
    const Json *old = was.find(key);
    if (old && key.find("rone") == std::string::npos && old->write() != value.write()) return true;
  }
  return false;
}

void Instrument::load(const Patch &next) {
  const Patch made = library.keepingDrone(next, library.now(core, sound));
  start(made, made);
  tell();
}

void Instrument::step(int by) {
  const int count = static_cast<int>(library.patches.size());
  if (!count) return;
  const Patch *at = library.patch(loaded.id);
  const int nth = at ? static_cast<int>(at - library.patches.data()) : 0;
  load(library.patches[static_cast<size_t>(((nth + by) % count + count) % count)]);
}

// As the web's applyDronePreset and applyDronePatch: what the last one brought and this one doesn't goes, and what was
// set by hand stays (ChromaKit/Drone.swift).
void Instrument::play(const Drone &next) {
  const Drone *last = drone();
  const bool isPreset = next.kind == "preset";
  std::set<std::string> gone;
  if (isPreset) {
    const bool wasScene = last && last->kind == "scene";
    if (wasScene) gone.insert("droneMasterVolume");
    if (wasScene || next.fields.find("droneRack")) { gone.insert("droneSubAmount"); gone.insert("droneReverbSend"); }
    for (const char *key : {"droneLfoAmount", "droneSaturation"}) if (!next.fields.find(key) && last && last->fields.find(key)) gone.insert(key);
  }
  chroma_begin(core);
  for (const Parameter &p : Parameter::all()) {
    const std::string setting = p.key.substr(0, p.key.find('.'));
    if (!next.fields.find(setting) && !gone.contains(setting)) continue;
    for (int n = 0; n < p.count; n++) chroma_set(core, p.id, n, library.given(p, n, next.fields));
  }
  chroma_set(core, CHROMA_DRONE_TRIM, 0, next.trim);
  if (isPreset) chroma_set(core, CHROMA_DRONE_ENABLED, 0, 1);
  chroma_end(core, false);
  Json::Group &fields = sound.fields.asGroup();
  fields["dronePreset"] = isPreset ? Json(next.name) : Json();
  fields["dronePatch"] = isPreset ? Json() : Json(next.name);
  if (!isPreset) fields["sequencerPreset"] = Json();
  tell();
}

void Instrument::setPlaying(const Playing &next) {
  const bool isNew = !(next == how);
  how = next;
  chroma_host(core, how.plays, how.keysPick, how.followsTempo);
  if (isNew && onChange) onChange(false);
}

void Instrument::hold(const Control &control) {
  letGo();
  held.store(control.address() + 1);
  edits.put({Edit::Kind::begin, control.address(), 0});
}
void Instrument::move(const Control &control, double value) {
  if (!control.move(core, value)) return;
  edits.put({Edit::Kind::value, control.address(), control.value(core)});
  if (onEdit) onEdit();
  if (onChange) onChange(false);
}
void Instrument::letGo() {
  const uint32_t was = held.exchange(0);
  if (!was) return;
  edits.put({Edit::Kind::end, was - 1, 0});
  if (onEdit) onEdit();
}

void Instrument::choose(const Control &slot, int effect) {
  if (static_cast<int>(slot.value(core)) == effect) return;
  set(slot, effect);
  const std::string sliders = slot.parameter->key.substr(0, slot.parameter->key.size() - 6) + "Params";
  for (const Control &c : Control::all()) {
    if (c.parameter->key != sliders) continue;
    double usual = c.parameter->usual;
    chroma_effect_slider(c.parameter->id, effect, c.nth, &usual);
    set(c, usual);
  }
}

// ---------- The picture ----------

void Instrument::give(const Image &image) {
  const Image small = image.filling(SHAPE, SCAN_W, SCAN_H);
  chroma_set_picture(core, small.rgba.data(), small.width, small.height);
}

bool Instrument::open(std::string_view file) {
  const auto image = readPicture(file, 2560);
  if (!image) return false;
  give(*image);
  shown = std::make_shared<const Image>(image->filling(SHAPE, SHOWN_W, SHOWN_H));
  return true;
}

void Instrument::showDemo(const std::string &file) {
  const auto found = std::find_if(std::begin(DEMOS), std::end(DEMOS), [&](const Demo &d) { return file == d.file; });
  const Demo &next = found == std::end(DEMOS) ? DEMOS[0] : *found;
  const auto bytes = contents(library.folder / (std::string(next.file) + "-wide.jpg"));
  if (bytes) open(*bytes);
  demo = next.file;
  name = next.name;
  photo.clear();
  if (onChange) onChange(false);
}

bool Instrument::showPhoto(std::string_view file, const std::string &newName) {
  const auto image = readPicture(file, 2560);
  if (!image) return false;
  // What is heard now is what the song opens with: the points read the JPEG that is saved.
  std::string jpeg = writeJpeg(image->filling(SHAPE, SHOWN_W, SHOWN_H));
  if (jpeg.empty() || !open(jpeg)) return false;
  photo = std::move(jpeg);
  name = cleanName(newName);
  if (onChange) onChange(false);
  return true;
}

// ---------- The song ----------

std::string Instrument::save() const {
  const auto file = [&](const Patch &patch) { return Json(Json::Group{{"app", "chromesthesia"}, {"version", library.version}, {"name", patch.name}, {"data", patch.fields}}); };
  Json::Group last{{"id", loaded.id}, {"patch", file(loaded)}, {"sound", file(library.now(core, sound))},
    {"device", Json::Group{{"volume", chroma_get(core, CHROMA_MASTER_VOLUME, 0)}, {"limiterCeiling", chroma_get(core, CHROMA_LIMITER_CEILING, 0)}}}};
  Json::Group song{{"chromesthesia-sound", std::move(last)}, {"chromesthesia-plays", static_cast<int>(how.plays)}, {"chromesthesia-keys", how.keysPick}, {"chromesthesia-tempo", how.followsTempo}};
  if (photo.empty()) song["chromesthesia-demo"] = demo;
  else { song["chromesthesia-photo"] = toBase64(photo); song["chromesthesia-photo-name"] = name; }
  return Json(std::move(song)).write();
}

bool Instrument::restore(std::string_view text) {
  if (text.size() > MOST_BYTES * 2) return false;
  const auto song = Json::read(text);
  const Json *last = song ? song->find("chromesthesia-sound") : nullptr;
  const std::string *id = last ? last->textAt("id") : nullptr;
  const Json *left = last ? last->find("sound") : nullptr;
  const Json *fields = left ? left->find("data") : nullptr;
  if (!id || !fields || !fields->isGroup()) return false;

  const Patch *ours = library.patch(*id);
  const auto made = [&](const Json &file, const Json &data) {
    const std::string *given = file.textAt("name");
    Patch p{ours ? ours->id : *id, ours ? ours->name : given ? cleanName(*given) : "Untitled", ours ? ours->about : "", 0, library.clean(data)};
    p.trim = ours ? ours->trim : library.trimOf(p.fields);
    return p;
  };
  const Json *before = last->find("patch"), *beforeFields = before ? before->find("data") : nullptr;
  Patch withChanges = made(*left, *fields);
  Patch patch = beforeFields && beforeFields->isGroup() ? made(*before, *beforeFields) : withChanges;
  start(std::move(patch), std::move(withChanges));
  if (const Json *device = last->find("device")) {
    if (const auto v = device->find("volume") ? device->find("volume")->number() : std::nullopt) chroma_set(core, CHROMA_MASTER_VOLUME, 0, *v);
    if (const auto v = device->find("limiterCeiling") ? device->find("limiterCeiling")->number() : std::nullopt) chroma_set(core, CHROMA_LIMITER_CEILING, 0, *v);
  }

  Playing next;
  const double plays = song->numberAt("chromesthesia-plays", static_cast<double>(next.plays));
  for (const ChromaPlays one : {CHROMA_ALWAYS, CHROMA_WITH_KEYS, CHROMA_WITH_SONG}) if (plays == static_cast<double>(one)) next.plays = one;
  next.keysPick = song->numberAt("chromesthesia-keys", 1) != 0;
  next.followsTempo = song->numberAt("chromesthesia-tempo", 1) != 0;
  how = next;
  chroma_host(core, how.plays, how.keysPick, how.followsTempo);

  const std::string *given = song->textAt("chromesthesia-photo"), *title = song->textAt("chromesthesia-photo-name"), *ownDemo = song->textAt("chromesthesia-demo");
  auto jpeg = given ? fromBase64(*given) : std::nullopt;
  if (jpeg && jpeg->size() <= MOST_BYTES && open(*jpeg)) {
    photo = std::move(*jpeg);
    name = title ? cleanName(*title) : "";
  } else {
    const auto quiet = std::exchange(onChange, nullptr); // the host is loading: the song isn't changed by it
    showDemo(ownDemo ? *ownDemo : "lake");
    onChange = quiet;
  }
  tell();
  return true;
}

} // namespace chroma::desktop
