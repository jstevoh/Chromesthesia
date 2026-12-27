#include "controls.hpp"
#include <algorithm>
#include <cassert>
#include <cctype>
#include <cmath>
#include <cstdio>
#include <string_view>
#include <unordered_map>
#include <utility>

namespace chroma::desktop {

const std::vector<Parameter> &Parameter::all() {
  static const std::vector<Parameter> all = [] {
    std::vector<Parameter> made;
    for (int n = 0; n < chroma_param_count(); n++) {
      const ChromaParamInfo info = chroma_param_info(n);
      Parameter p{info.id, info.key, info.count, info.min, info.max, info.usual, {}, info.stepped};
      while (const char *name = chroma_param_choice(info.id, static_cast<int>(p.choices.size()))) p.choices.emplace_back(name);
      made.push_back(std::move(p));
    }
    return made;
  }();
  return all;
}

const Parameter *Parameter::find(std::string_view key) {
  for (const Parameter &p : all()) if (p.key == key) return &p;
  return nullptr;
}

namespace {

using Unit = Control::Unit;
struct More { double min = 0, max = -1; Unit unit = Unit::percent; int nth = Control::ALL; bool byEar = false; std::vector<std::string> words = {}; };
const std::vector<std::string> OFF_ON = {"Off", "On"};
const std::vector<std::string> NOTES = {"C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"};

Control make(const char *group, std::string name, const std::string &key, More more = {}) {
  const Parameter *p = Parameter::find(key);
  assert(p && "a control for a number the engine doesn't have");
  Control c{p, p->count == 1 ? 0 : more.nth, group, std::move(name), more.min, more.max, more.unit, more.byEar, std::move(more.words)};
  if (c.words.empty()) for (std::string word : p->choices) { word[0] = static_cast<char>(std::toupper(static_cast<unsigned char>(word[0]))); c.words.push_back(std::move(word)); }
  if (c.min > c.max) { c.min = c.words.empty() ? p->min : 0; c.max = c.words.empty() ? p->max : static_cast<double>(c.words.size()) - 1; }
  return c;
}

std::vector<Control> made() {
  std::vector<Control> all = {
    make("Sound", "Sound mode", "soundMode", {.words = {"Points", "Landscape", "Score", "Color"}}),
    make("Sound", "Volume", "volume"),
    make("Sound", "Scanner", "isSynthMatrixEnabled", {.words = OFF_ON}),
    make("Sound", "Scanner volume", "synthMatrixVolume"),
    make("Sound", "Glide", "glide", {0.005, 1, Unit::seconds}),
    make("Sound", "Brightness", "cutoffMod", {0, 15000, Unit::hertz}),
    make("Sound", "Resonance", "qMod", {0, 30, Unit::plain}),
    make("Sound", "Light needed for a note", "triggerThreshold"),
    make("Pitch", "Lowest", "baseFreq", {20, 2000, Unit::hertz, Control::ALL, true}),
    make("Pitch", "Range", "freqRange", {0, 4000, Unit::hertz}),
    make("Pitch", "Keep to a scale", "isScaleLocked", {.words = OFF_ON}),
    make("Pitch", "Scale", "scaleName"),
    make("Pitch", "Root", "rootNoteIndex", {.words = NOTES}),
    make("Pitch", "Spacing", "pitchMode"),
    make("Voices", "Points", "voiceCount", {.unit = Unit::count}),
    make("Voices", "Wave", "voiceWaveShapes"),
    make("Voices", "Play on change", "playOnChange", {.words = OFF_ON}),
    make("Voices", "Play on motion", "playOnMotion", {.words = OFF_ON}),
    make("Voices", "Movement needed", "motionAmount"),
    make("Voices", "Bend up and down", "motionBend", {.unit = Unit::plain}),
    make("Voices", "Lean left and right", "motionPan"),
    make("Voices", "Attack", "adsr.attack", {0, 10, Unit::seconds}),
    make("Voices", "Decay", "adsr.decay", {0, 5, Unit::seconds}),
    make("Voices", "Sustain", "adsr.sustain"),
    make("Voices", "Release", "adsr.release", {0, 15, Unit::seconds}),
    make("Scan", "Speed", "scanSpeed", {0, 5, Unit::times}),
    make("Scan", "Speed with the tempo", "isScanSpeedSynced", {.words = OFF_ON}),
    make("Scan", "Size", "scanScale", {0.1, 3, Unit::times}),
    make("Scan", "Center across", "scanCenterX"),
    make("Scan", "Center down", "scanCenterY"),
    make("Scan", "On the beat", "isSequencerEnabled", {.words = OFF_ON}),
    make("Scan", "Tempo", "bpm", {20, 240, Unit::beats}),
    make("Scan", "Evolution", "isEvolving", {.words = OFF_ON}),
    make("Scan", "Evolution amount", "mutationAmount"),
  };
  constexpr const char *FROM[][2] = {{"Pitch", "frequency"}, {"Loudness", "amplitude"}, {"Filter", "cutoff"}, {"Resonance", "q"}, {"Left to right", "pan"}, {"Attack", "attack"}, {"Decay", "decay"}, {"Sustain", "sustain"}, {"Release", "release"}};
  const std::unordered_map<std::string, std::string> TRAITS = {{"X", "X position"}, {"Y", "Y position (down)"}, {"Height", "Height (up)"}, {"Size", "Size of the area"}}; // as in the app
  for (const auto &[name, key] : FROM) {
    Control c = make("Picture to Sound", std::string(name) + " from", std::string("voiceMappings.") + key);
    for (std::string &word : c.words) if (const auto longer = TRAITS.find(word); longer != TRAITS.end()) word = longer->second;
    all.push_back(std::move(c));
  }
  for (Control c : {
    make("Landscape", "Reach", "landscapeReach"),
    make("Landscape", "Smooth", "landscapeSmooth"),
    make("Score", "Sweep", "scoreTime", {.unit = Unit::seconds, .byEar = true}),
    make("Score", "Sweep on the beat", "scoreSynced", {.words = OFF_ON}),
    make("Score", "Direction", "scoreDirection", {.words = {"Left to right", "Right to left", "There and back"}}),
    make("Score", "Detail", "scoreDetail"),
    make("Score", "Fade", "scoreFade", {.unit = Unit::seconds, .byEar = true}),
    make("Score", "Stereo width", "scoreWidth"),
    make("Score", "Score lowest", "scoreLow", {.unit = Unit::hertz, .byEar = true}),
    make("Score", "Score range", "scoreOctaves", {.unit = Unit::plain}),
    make("Score", "Rows", "scoreRows"),
    make("Color", "Colors", "colourCount", {.unit = Unit::count}),
    make("Color", "Octaves between colors", "colourSpread", {.unit = Unit::plain}),
    make("Color", "Picture in the tone", "colourTone"),
  }) all.push_back(std::move(c));
  for (int n = 0; n < CHROMA_COLOURS; n++) all.push_back(make("Color", "Color " + std::to_string(n + 1), "colourOn", {.nth = n, .words = OFF_ON}));
  all.push_back(make("Rack", "Rack voice", "rack.model"));
  all.push_back(make("Rack", "Rack bed", "rack.bed"));
  constexpr const char *RACK[][2] = {{"timbre", "timbre"}, {"tone", "tone"}, {"attack", "attack"}, {"decay", "decay"}, {"hold", "hold"}, {"body", "body"}, {"drift", "drift"},
    {"level", "level"}, {"strum", "strum"}, {"space", "space"}, {"size", "size"}, {"shimmer", "shimmer"}, {"echo", "echo"}, {"echoFeedback", "repeats"}};
  for (const auto &[key, name] : RACK) all.push_back(make("Rack", std::string("Rack ") + name, std::string("rack.") + key));
  constexpr const char *SLOTS[][2] = {{"character", "Character"}, {"movement", "Movement"}, {"diffusion", "Diffusion"}, {"texture", "Texture"}};
  for (const auto &[key, name] : SLOTS) {
    all.push_back(make("Effects", name, std::string(key) + "Effect"));
    for (int n = 0; n < 5; n++) all.push_back(make("Effects", std::string(name) + " " + std::to_string(n + 1), std::string(key) + "Params", {.nth = n}));
  }
  for (Control c : {
    make("Output", "Reverb", "masterReverbSend"),
    make("Output", "Glue compression", "masterCompression"),
    make("Output", "Saturation", "masterSaturation"),
    make("Output", "Filter cutoff", "masterFilterCutoff"),
    make("Drone", "Drone", "isDroneEnabled", {.words = OFF_ON}),
    make("Drone", "Drone volume", "droneMasterVolume"),
    make("Drone", "Drone cutoff", "droneFilterCutoff", {20, 10000, Unit::hertz, Control::ALL, true}),
    make("Drone", "Drone resonance", "droneFilterResonance", {0, 20, Unit::plain}),
    make("Drone", "Drone spread", "droneSpread"),
    make("Drone", "Drone saturation", "droneSaturation"),
    make("Drone", "Drone reverb", "droneReverbSend"),
    make("Drone", "Drone sub-harmonic", "droneSubAmount"),
    make("Drone", "Drone LFO moves", "droneLfoTarget"),
    make("Drone", "Drone LFO speed", "droneLfoFreq", {0, 20, Unit::hertz}),
    make("Drone", "Drone LFO depth", "droneLfoAmount", {0, 2000, Unit::plain}),
  }) all.push_back(std::move(c));
  for (int voice = 0; voice < 4; voice++) {
    const std::string name = "Drone " + std::to_string(voice + 1);
    all.push_back(make("Drone", name + " frequency", "droneVoices.freq", {20, 2000, Unit::hertz, voice, true}));
    all.push_back(make("Drone", name + " detune", "droneVoices.detune", {-50, 50, Unit::cents, voice}));
    all.push_back(make("Drone", name + " volume", "droneVoices.volume", {.nth = voice}));
  }
  for (Control c : {
    make("Sequencer", "Sequencer", "isDroneSequencerEnabled", {.words = OFF_ON}),
    make("Sequencer", "Sequencer volume", "droneSequencerOverallVolume"),
    make("Sequencer", "Sequencer with the tempo", "droneSequencerSyncToGlobal", {.words = OFF_ON}),
    make("Sequencer", "Swing", "droneSequencerSwing"),
    make("Sequencer", "Generative", "isSequencerGenerative", {.words = OFF_ON}),
  }) all.push_back(std::move(c));
  return all;
}

std::string written(const char *how, double value) {
  char text[48];
  std::snprintf(text, sizeof text, how, value);
  return text;
}

} // namespace

const std::vector<Control> &Control::all() {
  static const std::vector<Control> all = made();
  return all;
}

const Control *Control::find(uint32_t address) {
  static const std::unordered_map<uint32_t, const Control *> byAddress = [] {
    std::unordered_map<uint32_t, const Control *> found;
    for (const Control &c : all()) found[c.address()] = &c;
    return found;
  }();
  const auto found = byAddress.find(address);
  return found == byAddress.end() ? nullptr : found->second;
}

double Control::usual() const { return std::clamp(parameter->usual, min, max); }

std::string Control::said(double value) const {
  if (!words.empty()) return words[static_cast<size_t>(std::clamp(std::lround(value), 0l, static_cast<long>(words.size()) - 1))];
  switch (unit) {
    case Unit::plain: return written("%.1f", value);
    case Unit::percent: return written("%.0f %%", value * 100);
    case Unit::seconds: return value < 0.1 ? written("%.0f ms", value * 1000) : written("%.2f s", value);
    case Unit::hertz: return value < 20 ? written("%.2f Hz", value) : written("%.0f Hz", value);
    case Unit::beats: return written("%.0f BPM", value);
    case Unit::times: return written("%.2f×", value);
    case Unit::cents: return written("%.0f ct", value);
    case Unit::count: return written("%.0f", value);
  }
  return {};
}

double Control::value(const ChromaEngine *engine) const { return std::clamp(chroma_get(engine, parameter->id, from()), min, max); }

bool Control::move(ChromaEngine *engine, double to_) const {
  if (!std::isfinite(to_)) return false;
  to_ = std::clamp(isStepped() ? std::round(to_) : to_, min, max);
  if (std::fabs(to_ - value(engine)) <= 1e-6 * std::max({std::fabs(min), std::fabs(max), max - min})) return false;
  for (int n = from(); n < to(); n++) chroma_set(engine, parameter->id, n, to_);
  return true;
}

} // namespace chroma::desktop
