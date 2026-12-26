#include "window.hpp"
#include <algorithm>
#include <cmath>

namespace chroma::desktop {
namespace {

// The app's colours (App/Look.swift). They are solid, so that small words stand out enough.
constexpr Colour PANEL{0.075, 0.067, 0.106}, ROW{0.133, 0.122, 0.176}, RAISED{0.2, 0.184, 0.263}, LILAC{0.655, 0.545, 0.980}, PLAY{0.486, 0.302, 0.922};
constexpr Colour WHITE{1, 1, 1}, SOFT{0.76, 0.74, 0.82}, TRACK{0.27, 0.25, 0.35};
constexpr size_t TABS = 4; // in a row
constexpr double GAP = 12, SIDE = 330, BAR = 48, TAB = 28, SLIDER = 46, CHOICE = 38;
const std::vector<std::string> PAGES = {"Sound", "Pitch", "Voices", "Scan", "Picture", "Rack", "Effects", "Output", "Drone", "Sequencer"};

std::string noteName(double hz) {
  constexpr const char *NAMES[] = {"C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"};
  const int midi = static_cast<int>(std::lround(69 + 12 * std::log2(hz / 440)));
  return std::string(NAMES[((midi % 12) + 12) % 12]) + std::to_string(static_cast<int>(std::floor(midi / 12.0)) - 1);
}

double heightOf(const Control *control) { return control && !control->isStepped() ? SLIDER : CHOICE; }
const Control &named(const char *name) {
  for (const Control &c : Control::all()) if (c.name == name) return c;
  return Control::all().front();
}
const Control &centerX() { static const Control &c = named("Center across"); return c; }
const Control &centerY() { static const Control &c = named("Center down"); return c; }
const Control &scanSize() { static const Control &c = named("Size"); return c; }

} // namespace

double placeOf(const Control &c, double value) {
  return std::clamp(c.byEar ? std::log(value / c.min) / std::log(c.max / c.min) : (value - c.min) / (c.max - c.min), 0.0, 1.0);
}
double valueAt(const Control &c, double place) {
  place = std::clamp(place, 0.0, 1.0);
  return std::clamp(c.byEar ? c.min * std::pow(c.max / c.min, place) : c.min + place * (c.max - c.min), c.min, c.max);
}

void Window::size(double newW, double newH) {
  w = std::clamp(newW, LEAST_W, MOST_W);
  h = std::clamp(newH, LEAST_H, MOST_H);
  scroll = std::clamp(scroll, 0.0, most());
}

// ---------- What is where ----------

Box Window::stage() const {
  const double roomW = w - SIDE - 3 * GAP, roomH = h - BAR - 3 * GAP;
  const double sw = std::min(roomW, roomH * Instrument::SHAPE), sh = sw / Instrument::SHAPE;
  return {GAP + (roomW - sw) / 2, GAP + (roomH - sh) / 2, sw, sh};
}
Box Window::panel() const { return {w - SIDE - GAP, GAP, SIDE, h - 2 * GAP}; }
Box Window::list() const { const Box p = panel(); return {p.x, p.y + 3 * TAB + GAP, p.w, p.h - 3 * TAB - GAP}; }

std::vector<Window::Row> Window::rows() const {
  std::vector<Row> all;
  Window *self = const_cast<Window *>(this); // the menus change the sound when chosen from, not this list
  const std::string &group = PAGES[page];
  if (group == "Drone") {
    const Drone *drone = instrument.drone();
    all.push_back({nullptr, "Drone sound", [self] { return self->droneMenu(); }, drone ? drone->name : "Choose"});
  }
  // The sound mode brings its own controls, right under it. A switch that waits for movement would only silence a still picture.
  const int mode = static_cast<int>(chroma_get(instrument.engine(), CHROMA_SOUND_MODE, 0));
  const std::string modes = mode == 1 ? "Landscape" : mode == 2 ? "Score" : mode == 3 ? "Color" : "";
  ChromaColour colours[CHROMA_COLOURS];
  const int has = modes == "Color" && group == "Sound" ? chroma_read_colours(instrument.engine(), colours) : 0;
  std::vector<const Control *> shown;
  for (const Control &c : Control::all()) {
    if (c.group == (group == "Picture" ? "Picture to Sound" : group) && !c.parameter->key.starts_with("motion") && c.parameter->key != "playOnMotion") shown.push_back(&c);
    if (group == "Sound" && c.parameter->id == CHROMA_SOUND_MODE && !modes.empty()) for (const Control &own : Control::all()) if (own.group == modes) shown.push_back(&own);
  }
  const EffectSlot *slot = nullptr;
  const EffectSlot::Effect *effect = nullptr;
  for (const Control *one : shown) {
    const Control &c = *one;
    if (c.parameter->id == CHROMA_COLOUR_ON && c.nth >= chroma_get(instrument.engine(), CHROMA_COLOUR_COUNT, 0)) continue;
    std::string name = c.name;
    if (group == "Effects") {
      if (!c.words.empty()) {
        for (const EffectSlot &s : instrument.library.effects) if (s.name == c.name) slot = &s;
        const size_t nth = static_cast<size_t>(c.value(instrument.engine()));
        effect = slot && nth < slot->effects.size() ? &slot->effects[nth] : nullptr;
      } else {
        // Only the sliders this effect has, by its own names for them.
        if (!effect || static_cast<size_t>(c.nth) >= effect->sliders.size()) continue;
        name = effect->sliders[static_cast<size_t>(c.nth)];
      }
    } else if (group != "Sound" && name.starts_with(group + " ") && name.size() > group.size() + 1) {
      name = name.substr(group.size() + 1);
      name[0] = static_cast<char>(std::toupper(static_cast<unsigned char>(name[0])));
      if (group == "Drone" && name[0] >= '1' && name[0] <= '4') name = "Voice " + name;
    }
    Row row{&c, std::move(name), nullptr, c.said(c.value(instrument.engine()))};
    if (c.isStepped() && !c.isSwitch()) row.menu = [self, &c] { return self->choices(c); };
    if (c.parameter->id == CHROMA_COLOUR_ON && c.nth < has) {
      const ChromaColour &k = colours[c.nth];
      row.name += std::string(", ") + k.instrument;
      row.swatch = Colour{k.red / 255.0, k.green / 255.0, k.blue / 255.0};
    }
    all.push_back(std::move(row));
  }
  return all;
}

double Window::most() const {
  double all = 0;
  for (const Row &row : rows()) all += heightOf(row.control);
  return std::max(0.0, all + 8 - list().h);
}

std::vector<Item> Window::all() const {
  Window *self = const_cast<Window *>(this);
  std::vector<Item> all;
  const Box s = stage();
  all.push_back({Item::Kind::stage, s, "Picture: " + instrument.pictureName(), "Drag to move the scan, scroll to size it"});

  const Box bar{GAP, h - BAR - GAP, w - SIDE - 3 * GAP, BAR};
  const double small = 40, keys = bar.w < 520 ? 166 : 196;
  const auto open = [self](std::vector<MenuItem> (Window::*menu)(), const Box &at) { return [self, menu, at] { self->openMenu((self->*menu)(), at); }; };
  const Box back{bar.x, bar.y, small, BAR}, patch{bar.x + small, bar.y, bar.w - 2 * small - keys - 44, BAR}, next{patch.x + patch.w, bar.y, small, BAR}, picture{next.x + small, bar.y, 44, BAR}, play{picture.x + 44, bar.y, keys, BAR};
  all.push_back({Item::Kind::button, back, "Previous patch", "", [self] { self->instrument.step(-1); }});
  all.push_back({Item::Kind::menu, patch, "Patch", instrument.patch().name, open(&Window::patchMenu, patch)});
  all.push_back({Item::Kind::button, next, "Next patch", "", [self] { self->instrument.step(1); }});
  all.push_back({Item::Kind::menu, picture, "Choose a picture", instrument.pictureName(), open(&Window::pictureMenu, picture)});
  all.push_back({Item::Kind::menu, play, "Keys and tempo", keysWords(), open(&Window::keysMenu, play)});

  const Box p = panel();
  for (size_t n = 0; n < PAGES.size(); n++) {
    const Box tab{p.x + static_cast<double>(n % TABS) * p.w / TABS, p.y + static_cast<double>(n / TABS) * TAB, p.w / TABS, TAB};
    all.push_back({Item::Kind::tab, tab, PAGES[n], "", [self, n] { self->page = n; self->scroll = 0; }, nullptr, 0, n == page});
  }
  const Box l = list();
  double y = l.y + 4 - scroll;
  for (Row &row : rows()) {
    const Box at{l.x, y, l.w, heightOf(row.control)};
    y += at.h;
    if (at.y + at.h <= l.y || at.y >= l.y + l.h) continue;
    Item item{Item::Kind::menu, at, std::move(row.name), std::move(row.value)};
    const Control *c = row.control;
    if (c) item.address = c->address();
    item.swatch = row.swatch;
    if (row.menu) item.press = [self, menu = std::move(row.menu), at] { self->openMenu(menu(), at); };
    else if (c->isSwitch()) {
      item.kind = Item::Kind::toggle;
      item.isOn = c->value(instrument.engine()) >= 0.5;
      item.press = [self, c] { self->instrument.set(*c, c->value(self->instrument.engine()) >= 0.5 ? 0 : 1); };
    } else {
      item.kind = Item::Kind::slider;
      item.step = [self, c](int by) { self->instrument.set(*c, valueAt(*c, placeOf(*c, c->value(self->instrument.engine())) + by / 20.0)); };
    }
    all.push_back(std::move(item));
  }
  return all;
}
std::vector<Item> Window::items() const { return all(); }

// ---------- The menus ----------

std::vector<MenuItem> Window::patchMenu() {
  std::vector<MenuItem> menu;
  for (const auto &[group, patches] : instrument.library.grouped()) {
    MenuItem item{group, nullptr};
    for (const Patch *patch : patches) {
      const bool isOn = patch->id == instrument.patch().id;
      item.isOn = item.isOn || isOn;
      item.inside.push_back({patch->name, [this, patch] { instrument.load(*patch); }, isOn});
    }
    menu.push_back(std::move(item));
  }
  return menu;
}

std::vector<MenuItem> Window::droneMenu() {
  std::vector<MenuItem> menu;
  const Drone *now = instrument.drone();
  for (const char *kind : {"preset", "scene"}) {
    menu.push_back({std::string_view(kind) == "preset" ? "Presets" : "Scenes", nullptr});
    for (const Drone &drone : instrument.library.drones) if (drone.kind == kind) menu.push_back({drone.name, [this, &drone] { instrument.play(drone); }, now == &drone});
  }
  return menu;
}

std::vector<MenuItem> Window::pictureMenu() {
  std::vector<MenuItem> menu;
  menu.push_back({"Open a Picture…", [this] {
    if (shell) shell->openPicture([this](std::string bytes, std::string name) { open(bytes, name); });
  }});
  menu.push_back({"Pictures to try", nullptr});
  for (const auto &demo : Instrument::DEMOS) menu.push_back({demo.name, [this, &demo] { instrument.showDemo(demo.file); }, instrument.isDemo(demo.file)});
  return menu;
}

std::vector<MenuItem> Window::keysMenu() {
  const Playing now = instrument.playing();
  const auto with = [this, now](auto change) { return [this, now, change] { Playing next = now; change(next); instrument.setPlaying(next); }; };
  return {
    {"It sounds", nullptr},
    {"While a key is held", with([](Playing &p) { p.plays = CHROMA_WITH_KEYS; }), now.plays == CHROMA_WITH_KEYS},
    {"While the song plays", with([](Playing &p) { p.plays = CHROMA_WITH_SONG; }), now.plays == CHROMA_WITH_SONG},
    {"Always", with([](Playing &p) { p.plays = CHROMA_ALWAYS; }), now.plays == CHROMA_ALWAYS},
    {"And", nullptr},
    {"Keys choose the key", with([](Playing &p) { p.keysPick = !p.keysPick; }), now.keysPick},
    {"Follow the song’s tempo", with([](Playing &p) { p.followsTempo = !p.followsTempo; }), now.followsTempo},
  };
}

std::string Window::keysWords() const {
  switch (instrument.playing().plays) {
    case CHROMA_WITH_KEYS: return "Plays with keys";
    case CHROMA_WITH_SONG: return "Plays with the song";
    default: return "Plays always";
  }
}

std::vector<MenuItem> Window::choices(const Control &c) {
  std::vector<MenuItem> menu;
  const double now = c.value(instrument.engine());
  const bool isEffect = c.group == "Effects";
  for (int n = static_cast<int>(std::lround(c.min)); n <= static_cast<int>(std::lround(c.max)); n++)
    menu.push_back({c.said(n), [this, &c, n, isEffect] { if (isEffect) instrument.choose(c, n); else instrument.set(c, n); }, std::lround(now) == n});
  return menu;
}

// ---------- The mouse ----------

void Window::press(double x, double y, int clicks) {
  trouble.clear();
  for (const Item &item : all()) {
    if (!item.at.holds(x, y)) continue;
    const Box l = list();
    if (item.address && !l.holds(x, y)) continue; // a row half under the tabs
    if (item.kind == Item::Kind::stage) {
      if (clicks == 2) { instrument.set(centerX(), 0.5); instrument.set(centerY(), 0.5); instrument.set(scanSize(), 1); return; }
      grip = Grip::stage;
      gripX = x; gripY = y;
      fromX = centerX().value(instrument.engine());
      fromY = centerY().value(instrument.engine());
    } else if (item.kind == Item::Kind::slider) {
      const Control *c = Control::find(item.address);
      if (clicks == 2) { double usual = c->usual(); if (c->group == "Effects") { const std::string &key = c->parameter->key; const Parameter *chooser = Parameter::find(key.substr(0, key.size() - 6) + "Effect"); chroma_effect_slider(c->parameter->id, static_cast<int>(chroma_get(instrument.engine(), chooser->id, 0)), c->nth, &usual); } instrument.set(*c, usual); return; }
      grip = Grip::slider;
      gripped = c;
      track = {item.at.x + 14, item.at.y + 32, item.at.w - 28, 4};
      at = placeOf(*c, c->value(instrument.engine()));
      gripX = x;
      instrument.hold(*c);
      // On the track the knob comes to the mouse; on the words it is taken along.
      if (y > item.at.y + 20) { at = std::clamp((x - track.x) / track.w, 0.0, 1.0); instrument.move(*c, valueAt(*c, at)); }
    } else if (item.press) {
      // A copy: what it does may change the list it stands in.
      const auto act = item.press;
      act();
    }
    return;
  }
}

void Window::drag(double x, double y, bool isFine) {
  if (grip == Grip::slider) {
    at += (x - gripX) / track.w * (isFine ? 0.1 : 1);
    gripX = x;
    instrument.move(*gripped, valueAt(*gripped, at));
  } else if (grip == Grip::stage) {
    const Box s = stage();
    if (std::hypot(x - gripX, y - gripY) < 3 && centerX().value(instrument.engine()) == fromX && centerY().value(instrument.engine()) == fromY) return;
    instrument.set(centerX(), fromX + (x - gripX) / s.w);
    instrument.set(centerY(), fromY + (y - gripY) / s.h);
  }
}
void Window::release() {
  if (grip == Grip::slider) instrument.letGo();
  grip = Grip::none;
  gripped = nullptr;
}
void Window::wheel(double x, double y, double by) {
  if (list().holds(x, y)) scroll = std::clamp(scroll - by, 0.0, most());
  else pinch(x, y, std::exp(by * 0.005));
}
void Window::pinch(double x, double y, double times) { if (stage().holds(x, y)) instrument.set(scanSize(), scanSize().value(instrument.engine()) * times); }

// ---------- Drawing ----------

bool Window::isNew() {
  ChromaPoint points[CHROMA_POINTS];
  std::string now;
  if (chroma_read(instrument.engine(), points) > 0) return true; // the points move
  for (const Item &item : all()) { now += item.name; now += item.value; now += item.isOn ? '1' : '0'; if (const Control *c = item.address ? Control::find(item.address) : nullptr) now += std::to_string(c->value(instrument.engine())); }
  for (const ChromaPoint &p : points) if (p.shown) now += std::to_string(p.x) + std::to_string(p.y);
  now += std::to_string(chroma_playhead(instrument.engine())) + trouble + std::to_string(w) + std::to_string(h) + std::to_string(scroll);
  if (now == last) return false;
  last = std::move(now);
  return true;
}

void Window::draw(Canvas &canvas) {
  canvas.box({0, 0, w, h}, 0, PANEL);
  const Box s = stage();
  if (const auto picture = instrument.picture()) canvas.picture(picture, s, 12);
  else canvas.box(s, 12, ROW);
  drawPoints(canvas, s);

  const Box p = panel(), l = list();
  canvas.box({GAP, h - BAR - GAP, w - SIDE - 3 * GAP, BAR}, 12, ROW);
  canvas.box({p.x, p.y, p.w, 3 * TAB}, 10, ROW);
  canvas.box(l, 12, ROW);
  bool isInList = false;
  for (const Item &item : all()) {
    const Box &b = item.at;
    if (!isInList && b.x >= l.x && b.y + b.h > l.y && item.kind != Item::Kind::tab) { canvas.clip(l); isInList = true; }
    switch (item.kind) {
      case Item::Kind::stage: break;
      case Item::Kind::tab:
        if (item.isOn) canvas.box({b.x + 3, b.y + 3, b.w - 6, b.h - 6}, 7, PLAY);
        canvas.text(item.name, b, Align::middle, 12.5, item.isOn, item.isOn ? WHITE : SOFT);
        break;
      case Item::Kind::button: { // the two arrows beside the patch
        const double x = b.x + b.w / 2, y = b.y + b.h / 2, d = item.name.starts_with("Prev") ? 3.5 : -3.5;
        canvas.line(x + d, y - 7, x - d, y, 2, WHITE);
        canvas.line(x - d, y, x + d, y + 7, 2, WHITE);
        break;
      }
      case Item::Kind::menu:
        if (item.name == "Patch") {
          const std::string words = item.value + (instrument.isChanged() ? " (changed)" : "");
          canvas.text(words, {b.x + 4, b.y + 6, b.w - 8, 20}, Align::left, 14, true, WHITE);
          canvas.text(instrument.pictureName(), {b.x + 4, b.y + 25, b.w - 8, 16}, Align::left, 11.5, false, SOFT);
        } else if (item.name == "Choose a picture") { // a framed hill
          const double x = b.x + 11, y = b.y + 15;
          for (const auto &[x1, y1, x2, y2] : {std::array{0., 0., 22., 0.}, {22., 0., 22., 18.}, {22., 18., 0., 18.}, {0., 18., 0., 0.}, {2., 15., 8., 8.}, {8., 8., 13., 14.}, {12., 13., 15., 10.}, {15., 10., 20., 15.}}) canvas.line(x + x1, y + y1, x + x2, y + y2, 1.6, WHITE);
          canvas.disc(x + 16, y + 5, 1.8, WHITE);
        } else if (item.name == "Keys and tempo") {
          canvas.box({b.x + 4, b.y + 8, b.w - 10, b.h - 16}, 8, RAISED);
          canvas.text(item.value, {b.x + 16, b.y, b.w - 46, b.h}, Align::left, 13, false, WHITE);
          canvas.line(b.x + b.w - 26, b.y + 22, b.x + b.w - 22, b.y + 26.5, 1.8, SOFT);
          canvas.line(b.x + b.w - 22, b.y + 26.5, b.x + b.w - 18, b.y + 22, 1.8, SOFT);
        } else {
          canvas.text(item.name, {b.x + 14, b.y, b.w * 0.5 - 14, b.h}, Align::left, 13, false, WHITE);
          canvas.text(item.value, {b.x + b.w * 0.5, b.y, b.w * 0.5 - 30, b.h}, Align::right, 13, false, LILAC);
          const double x = b.x + b.w - 18, y = b.y + b.h / 2;
          canvas.line(x - 4, y - 2, x, y + 2.5, 1.8, SOFT);
          canvas.line(x, y + 2.5, x + 4, y - 2, 1.8, SOFT);
        }
        break;
      case Item::Kind::toggle:
        if (item.swatch) {
          canvas.disc(b.x + 22, b.y + b.h / 2, 8, *item.swatch);
          canvas.ring(b.x + 22, b.y + b.h / 2, 8, 1, {1, 1, 1, 0.5});
        }
        canvas.text(item.name, {b.x + (item.swatch ? 40 : 14), b.y, b.w - (item.swatch ? 98 : 72), b.h}, Align::left, 13, false, WHITE);
        canvas.box({b.x + b.w - 50, b.y + b.h / 2 - 10, 36, 20}, 10, item.isOn ? PLAY : TRACK);
        canvas.disc(b.x + b.w - (item.isOn ? 24 : 40), b.y + b.h / 2, 8, WHITE);
        break;
      case Item::Kind::slider: {
        const Control *c = Control::find(item.address);
        const double place = placeOf(*c, c->value(instrument.engine())), x = b.x + 14, y = b.y + 34, wide = b.w - 28;
        canvas.text(item.name, {x, b.y + 4, wide - 76, 20}, Align::left, 13, false, WHITE);
        canvas.text(item.value, {x + wide - 76, b.y + 4, 76, 20}, Align::right, 12.5, false, SOFT);
        canvas.box({x, y - 2, wide, 4}, 2, TRACK);
        if (place > 0) canvas.box({x, y - 2, std::max(4.0, wide * place), 4}, 2, LILAC);
        canvas.disc(x + wide * place, y, 7, WHITE);
        break;
      }
    }
  }
  if (isInList) canvas.unclip();
  if (const double far = most(); far > 0) {
    const double part = l.h / (l.h + far);
    canvas.box({l.x + l.w - 5, l.y + 4 + (l.h - 8) * (1 - part) * scroll / far, 3, (l.h - 8) * part}, 1.5, {1, 1, 1, 0.35});
  }
  if (!trouble.empty()) {
    const double wide = canvas.width(trouble, 13, false) + 28;
    canvas.box({s.x + (s.w - wide) / 2, s.y + 14, wide, 34}, 9, {0, 0, 0, 0.8});
    canvas.text(trouble, {s.x + (s.w - wide) / 2, s.y + 14, wide, 34}, Align::middle, 13, false, WHITE);
  }
}

void Window::drawPoints(Canvas &canvas, const Box &s) {
  ChromaPoint points[CHROMA_POINTS];
  const int sounding = chroma_read(instrument.engine(), points);
  hasSounded = hasSounded || sounding > 0;
  canvas.clip(s);
  // In landscape mode a point's tone is a loop over the picture, in score mode a line across it is read.
  constexpr int PLACES = 48;
  float loop[2 * PLACES];
  for (int n = 0; n < CHROMA_POINTS; n++) {
    if (!points[n].shown || !chroma_loop(instrument.engine(), n, loop, PLACES)) continue;
    for (const auto &[width, colour] : {std::pair{3.0, Colour{0, 0, 0, 0.3}}, {1.4, Colour{1, 1, 1, 0.75}}})
      for (int k = 0; k < PLACES; k++) {
        const int next = (k + 1) % PLACES;
        canvas.line(s.x + loop[2 * k] * s.w, s.y + loop[2 * k + 1] * s.h, s.x + loop[2 * next] * s.w, s.y + loop[2 * next + 1] * s.h, width, colour);
      }
  }
  const double playhead = chroma_playhead(instrument.engine());
  if (playhead >= 0) {
    const double x = s.x + playhead * s.w;
    canvas.line(x, s.y, x, s.y + s.h, 4, {0, 0, 0, 0.35});
    canvas.line(x, s.y, x, s.y + s.h, 2, {1, 1, 1, 0.9});
  }
  for (const ChromaPoint &p : points) {
    if (!p.shown) continue;
    const double x = s.x + p.x * s.w, y = s.y + p.y * s.h;
    if (p.hz <= 0) { canvas.ring(x, y, 4, 1.5, {1, 1, 1, 0.55}); continue; }
    canvas.glow(x, y, 26, 0.55);
    canvas.disc(x, y, 6, WHITE);
    canvas.ring(x, y, 6, 1, {0, 0, 0, 0.35});
    if (playhead >= 0) continue; // up to 32 rows on one line: no room for names
    const std::string name = noteName(p.hz);
    const double wide = canvas.width(name, 11, true) + 12;
    const Box box{std::clamp(x - wide / 2, s.x + 2, s.x + s.w - wide - 2), y - s.y > 40 ? y - 32 : y + 14, wide, 18};
    canvas.box(box, 6, {0, 0, 0, 0.7});
    canvas.text(name, box, Align::middle, 11, true, WHITE);
  }
  // Silence is right until a key is held, and looks like a fault to someone who opens it for the first time.
  if (!hasSounded && instrument.playing().plays != CHROMA_ALWAYS) {
    const char *words = instrument.playing().plays == CHROMA_WITH_KEYS ? "Hold a key to hear the picture" : "Play the song to hear the picture";
    const double wide = canvas.width(words, 14, true) + 32;
    canvas.box({s.x + (s.w - wide) / 2, s.y + s.h - 58, wide, 38}, 10, {0, 0, 0, 0.75});
    canvas.text(words, {s.x + (s.w - wide) / 2, s.y + s.h - 58, wide, 38}, Align::middle, 14, true, WHITE);
  }
  canvas.unclip();
}

} // namespace chroma::desktop
