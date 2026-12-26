// The plug-in's own parts without a host (scripts/native-desktop-check.mjs):
//   chroma-desktop-test              tries them, and fails with what is wrong
//   chroma-desktop-test controls     what a host is shown, one a line: address|group|name|min|max|stepped|choices
//   chroma-desktop-test numbers      each shipped patch as the engine has it once loaded, as JSON
#include "window.hpp"
#include <cmath>
#include <cstdio>
#include <iostream>

using namespace chroma::desktop;

static int fails = 0;
static void need(bool isRight, const std::string &what) { if (!isRight) { fails++; std::cerr << "FAIL  " << what << "\n"; } }
static void done(const char *what) { std::cout << "ok    " << what << std::endl; }

static std::vector<float> play(Instrument &it, double seconds) {
  std::vector<float> all;
  float left[256], right[256];
  for (int n = 0; n < seconds * 48000 / 256; n++) { it.render(left, right, 256); for (int k = 0; k < 256; k++) { all.push_back(left[k]); all.push_back(right[k]); } }
  return all;
}
static double loud(const std::vector<float> &x) { double sum = 0; for (const float v : x) sum += v * v; return 20 * std::log10(std::sqrt(sum / static_cast<double>(x.size())) + 1e-12); }

struct TestShell : Shell {
  std::vector<MenuItem> items;
  std::string file;
  void menu(std::vector<MenuItem> all, const Box &) override { items = std::move(all); }
  void openPicture(std::function<void(std::string, std::string)> chosen) override { chosen(file, "Mine"); }
  void redraw() override {}
};

static int tries(const Library &library) {
  need(library.patches.size() >= 60 && library.drones.size() >= 30 && library.effects.size() == 4 && library.known.size() > 80, "the plug-in's files are not all there");

  { // ---------- JSON ----------
    for (const char *text : {"{\"a\":[1,2.5,-3e-7,true,false,null,\"x\\\"\\\\\\n\"],\"b\":{}}", "0.1", "[]"}) { const auto once = Json::read(text); need(once && Json::read(once->write()) && Json::read(once->write())->write() == once->write(), std::string("JSON changes on its way: ") + text); }
    need(Json::read("0.1")->number() == 0.1 && Json::read("\"\\ud83c\\udfb9\"")->text()->size() == 4, "JSON reads a number or a sign wrong");
    for (const char *text : {"", "{", "[1,", "{\"a\"}", "1 2", "nul", "\"\\ud800\"", "\"abc", "[1]]", "1e999", "--1"}) need(!Json::read(text), std::string("damaged JSON is read: ") + text);
    need(!Json::read(std::string(100000, '[')), "JSON without an end to its depth is read");
    for (const std::string &text : {std::string(), std::string("a"), std::string("ab"), std::string("abc"), std::string("\0\xff\x80", 3)}) need(fromBase64(toBase64(text)) == text, "base64 changes on its way");
    need(!fromBase64("a?==") && !fromBase64("abc"), "damaged base64 is read");
    done("JSON and base64");
  }

  { // ---------- a song ----------
    Instrument a(library);
    int told = 0;
    a.onChange = [&](bool) { told++; };
    a.load(library.patches[7]);
    a.play(library.drones[3]);
    const Control &speed = *Control::find(CHROMA_SCAN_SPEED << 8), &attack = *Control::find(CHROMA_ATTACK << 8 | 255), &cutoff = *Control::find(CHROMA_CUTOFF_MOD << 8);
    a.set(speed, 1.2345678901234);
    a.choose(*Control::find(CHROMA_MOVEMENT_EFFECT << 8), 2);
    chroma_set(a.engine(), CHROMA_CUTOFF_MOD, 0, 17000); // past its slider's end
    chroma_set(a.engine(), CHROMA_ATTACK, 3, 0.77);      // one voice unlike the others
    a.setPlaying({CHROMA_WITH_SONG, false, false});
    const auto photo = contents(library.folder / "meadow-wide.jpg");
    need(photo && a.showPhoto(*photo, "Garden \"1\""), "a photo is not opened");
    need(told > 5, "the host is not told of changes");
    const std::string song = a.save();
    Instrument b(library);
    need(b.restore(song), "a song is not opened");
    need(b.save() == song, "a song saved, opened and saved is another");
    need(b.playing() == a.playing() && b.pictureName() == "Garden \"1\"" && b.drone() == a.drone() && b.patch().id == a.patch().id && b.isChanged(), "a song forgets how it is played, its picture, its drone or its patch");
    int apart = 0;
    for (const Parameter &p : Parameter::all()) for (int n = 0; n < p.count; n++) apart += chroma_get(a.engine(), p.id, n) != chroma_get(b.engine(), p.id, n);
    need(!apart, std::to_string(apart) + " numbers of a song are others once it is opened");
    // A host says every number back, as a float and inside the slider's ends. None may move for that.
    for (const Control &c : Control::all()) b.hostMoves(c.address(), static_cast<float>(c.value(b.engine())));
    need(b.save() == song, "a host that says the numbers back changes the song");
    b.hostMoves(cutoff.address(), 900);
    b.hostMoves(attack.address(), 0.5);
    need(chroma_get(b.engine(), CHROMA_CUTOFF_MOD, 0) == 900 && chroma_get(b.engine(), CHROMA_ATTACK, 3) == 0.5 && chroma_get(b.engine(), CHROMA_ATTACK, 0) == 0.5, "automation doesn't move a number");
    b.hold(speed);
    b.hostMoves(speed.address(), 4);
    need(b.engine() && speed.value(b.engine()) != 4, "the host moves a slider out of the hand that holds it");
    b.letGo();
    done("a song opens as it was saved, to the last digit");

    // Both play the same, at another rate too.
    a.restore(song);
    for (Instrument *it : {&a, &b}) { it->restore(song); it->setPlaying({}); it->prepare(44100); chroma_midi(it->engine(), 0x90, 60, 100); }
    const auto x = play(a, 2), y = play(b, 2);
    need(x == y && loud(x) > -50, "the same song plays two sounds, or none: " + std::to_string(loud(x)) + " dB");
    a.prepare(44100); // a bounce: nothing of before is left
    chroma_midi(a.engine(), 0x90, 60, 100);
    need(play(a, 2) == x, "a bounce sounds otherwise the second time");
    done("the same song gives the same samples");

    // What is damaged is turned down, or read as far as it makes sense.
    const std::string was = a.save();
    for (const std::string &bad : {std::string(), std::string("x"), song.substr(0, song.size() / 2), std::string("{}"), std::string("{\"chromesthesia-sound\":{\"id\":\"x\",\"sound\":7}}")}) need(!a.restore(bad), "a damaged song is opened");
    need(a.save() == was, "a damaged song changes the sound");
    uint32_t seed = 5;
    for (int k = 0; k < 300; k++) {
      std::string bad = Json::read(song)->write();
      bad.erase(bad.find("\"chromesthesia-photo\""), bad.find("\"chromesthesia-photo-name\"") - bad.find("\"chromesthesia-photo\"")); // or most hits fall in the photo
      for (int j = 0; j < 4; j++) { seed = seed * 1103515245 + 12345; bad[seed / 65536 % bad.size()] = "0,]}{\"-e9"[seed / 7 % 9]; }
      a.restore(bad);
      play(a, 0.01);
    }
    done("damaged songs do no harm");
  }

  { // ---------- what only the app has, and the web's names of before ----------
    Instrument it(library);
    Json saved = library.now(it.engine(), it.patch()).fields;
    need(!saved.find("soundMode") && !saved.find("scoreTime"), "a setting that the web doesn't have is in a patch that doesn't use it");
    it.set(*Control::find(CHROMA_SOUND_MODE << 8), 2);
    it.set(*Control::find(CHROMA_SCORE_ROWS << 8), 0);
    saved = library.now(it.engine(), it.patch()).fields;
    need(saved.textAt("soundMode") && *saved.textAt("soundMode") == "score" && saved.numberAt("scoreRows", 0) == 64, "score mode is not saved as the app saves it");
    const std::string song = it.save();
    Instrument b(library);
    need(b.restore(song) && chroma_get(b.engine(), CHROMA_SOUND_MODE, 0) == 2 && chroma_get(b.engine(), CHROMA_SCORE_ROWS, 0) == 0, "a song forgets its sound mode");
    for (const auto &[was, now] : library.renamed) need(library.patch(was) && library.patch(was)->name == now, "a song can't find " + was + " by its name of now");
    need(!library.renamed.empty() && !library.patch("Weather Vane"), "a patch that only moving pictures play is offered");
    done("the app's own settings and older names");
  }

  { // ---------- each patch ----------
    Instrument it(library);
    int silent = 0, changed = 0;
    for (const Patch &patch : library.patches) {
      it.load(patch);
      changed += it.isChanged();
      it.prepare(48000);
      chroma_midi(it.engine(), 0x90, 57, 100);
      if (loud(play(it, 3)) < -60) { silent++; std::cerr << "silent: " << patch.name << "\n"; }
    }
    need(!silent, std::to_string(silent) + " patches are silent while a key is held");
    need(!changed, std::to_string(changed) + " patches are \"changed\" as soon as they are loaded");
    done("every patch sounds while a key is held");
  }

  { // ---------- the window ----------
    Instrument it(library);
    Window window(it);
    TestShell shell;
    window.shell = &shell;
    const auto find = [&](const std::string &name) { for (const Item &i : window.items()) if (i.name == name) return i; need(false, "nothing in the window is called " + name); return Item{}; };
    const auto click = [&](const std::string &name, int clicks = 1) { const Box b = find(name).at; window.press(b.x + b.w / 2, b.y + b.h / 2, clicks); window.release(); };
    const auto edits = [&] { std::string all; while (const Edit *e = it.edits.next()) { all += "bve"[static_cast<int>(e->kind)]; it.edits.took(); } return all; };
    size_t found = 0;
    std::set<uint32_t> seen;
    const Control &mode = *Control::find(CHROMA_SOUND_MODE << 8);
    it.set(*Control::find(CHROMA_COLOUR_COUNT << 8), CHROMA_COLOURS);
    for (const char *page : {"Sound", "Sound", "Sound", "Sound", "Pitch", "Voices", "Scan", "Picture", "Rack", "Effects", "Output", "Drone", "Sequencer"}) {
      click(page);
      for (int k = 0; k < 60; k++) { for (const Item &i : window.items()) if (i.address) seen.insert(i.address); window.wheel(window.width() - 100, 300, -40); }
      if (std::string_view(page) == "Sound") it.set(mode, std::fmod(mode.value(it.engine()) + 1, 4)); // its controls come with it
    }
    found = seen.size();
    edits();
    need(found >= Control::all().size() - 20, "the window has " + std::to_string(found) + " of " + std::to_string(Control::all().size()) + " controls");
    click("Sound");
    const Box b = find("Brightness").at;
    window.press(b.x + 14, b.y + 34, 1);
    for (int k = 0; k <= 10; k++) window.drag(b.x + 14 + (b.w - 28) * k / 20, b.y + 34, false);
    window.release();
    const double half = chroma_get(it.engine(), CHROMA_CUTOFF_MOD, 0);
    need(std::fabs(half - 7500) < 1, "a slider drawn to its middle is at " + std::to_string(half));
    const std::string told = edits();
    need(told.front() == 'b' && told.back() == 'e' && told.find("vvvv") == 1 && told.find('e') == told.size() - 1, "the host hears of a drag as " + told);
    click("Scanner");
    need(chroma_get(it.engine(), CHROMA_SYNTH_ENABLED, 0) == 0 && edits() == "bve", "a switch does nothing");
    click("Next patch");
    need(it.patch().id == library.patches[1].id, "the next patch is not loaded");
    click("Patch");
    need(shell.items.size() == library.grouped().size(), "the patch menu lacks a heading");
    shell.items[2].inside[1].chosen();
    need(it.patch().name == shell.items[2].inside[1].words, "a patch chosen is not loaded");
    click("Pitch");
    click("Scale");
    need(shell.items.size() == 13, "the scales are not all in the menu");
    shell.items[4].chosen();
    need(chroma_get(it.engine(), CHROMA_SCALE, 0) == 4, "a scale chosen is not set");
    click("Effects");
    click("Character");
    shell.items[1].chosen();
    need(find("Tone").kind == Item::Kind::slider, "an effect chosen has no sliders");
    const Item stage = window.items().front();
    window.press(stage.at.x + 100, stage.at.y + 100, 1);
    window.drag(stage.at.x + 100 + stage.at.w / 4, stage.at.y + 100, false);
    window.release();
    need(std::fabs(chroma_get(it.engine(), CHROMA_SCAN_CENTER_X, 0) - 0.75) < 1e-6, "dragging the picture doesn't move the scan");
    shell.file = "no picture";
    click("Choose a picture");
    shell.items[0].chosen();
    need(it.pictureName() == "Lake at Dusk", "a file that is no picture replaces one");
    click("Keys and tempo");
    shell.items[3].chosen();
    need(it.playing().plays == CHROMA_ALWAYS, "how it plays is not set");
    window.isNew();
    need(!window.isNew(), "the window is drawn again when nothing changed");
    for (const double w : {1.0, 700.0, 3000.0}) for (const double h : {1.0, 400.0, 2000.0}) {
      window.size(w, h);
      for (const Item &i : window.items()) need(i.at.x >= 0 && i.at.w > 30 && i.at.x + i.at.w <= window.width(), i.name + " is outside a window of " + std::to_string(static_cast<int>(w)));
    }
    done("the window's sliders, switches and menus");
  }
  return fails ? 1 : 0;
}

int main(int count, char **words) {
  const std::string what = count > 1 ? words[1] : "";
  if (what == "controls") {
    for (const Control &c : Control::all()) {
      std::string choices;
      for (const std::string &word : c.words) choices += (choices.empty() ? "" : ",") + word;
      std::printf("%u|%s|%s|%.17g|%.17g|%d|%s\n", c.address(), c.group.c_str(), c.name.c_str(), c.min, c.max, c.isStepped(), choices.c_str());
    }
    return 0;
  }
  const Library library{std::filesystem::path(RESOURCES)};
  if (what == "numbers") {
    ChromaEngine *engine = chroma_create(48000);
    Json::Group all;
    for (const Patch &patch : library.patches) {
      library.load(engine, patch);
      Json::Group numbers;
      for (const Parameter &p : Parameter::all()) { Json::List list; for (int n = 0; n < p.count; n++) list.push_back(chroma_get(engine, p.id, n)); numbers[p.key] = std::move(list); }
      all[patch.name] = std::move(numbers);
    }
    std::cout << Json(std::move(all)).write();
    chroma_destroy(engine);
    return 0;
  }
  return tries(library);
}
