// The numbers of the engine that a host shows, moves and records. They are the ones of the Audio Unit inside the app
// (ChromaUnit/Controls.swift), with the same ids, ranges and names; scripts/native-desktop-check.mjs compares the two.
#pragma once
#include "chroma_core.h"
#include <cstdint>
#include <string>
#include <string_view>
#include <vector>

namespace chroma::desktop {

/// One of the engine's numbers, by its name in a saved patch.
struct Parameter {
  int id;
  std::string key;
  int count; // 1, one for each voice, or one for each step of each voice
  double min, max, usual;
  std::vector<std::string> choices; // empty for a plain number or a switch

  bool hasSteps() const { return count > CHROMA_POINTS; }
  /// How long its list in a saved patch is: a list of steps is inside its voice.
  int lists() const { return hasSteps() ? count / CHROMA_STEPS : count; }

  static const std::vector<Parameter> &all();
  /// nullptr for a name that isn't there.
  static const Parameter *find(std::string_view key);
};

struct Control {
  enum class Unit { plain, percent, seconds, hertz, beats, times, cents, count };
  static constexpr int ALL = 255; // all voices at once, as in the app

  const Parameter *parameter;
  int nth; // the voice or the slider, or ALL
  std::string group, name;
  double min, max;
  Unit unit;
  bool byEar; // half of its way is half of its octaves
  std::vector<std::string> words; // the names of its choices

  /// For good: songs hold it. The engine's id and which one of its numbers.
  uint32_t address() const { return static_cast<uint32_t>(parameter->id) << 8 | static_cast<uint32_t>(nth); }
  int from() const { return nth == ALL ? 0 : nth; }
  int to() const { return nth == ALL ? parameter->count : nth + 1; }
  bool isSwitch() const { return words.size() == 2 && words[0] == "Off"; }
  bool isStepped() const { return !words.empty() || unit == Unit::count; }
  double usual() const;
  std::string said(double value) const;

  /// What the host is told: inside the slider's ends.
  double value(const ChromaEngine *engine) const;
  /// From the host or the window. False when nothing had to move: a host sends back what it was told, often as a
  /// float, and that must not put a point on the next pixel, nor give all voices the first one's number.
  bool move(ChromaEngine *engine, double value) const;

  /// In the order the host has them. New ones go at the end: Logic knows them by their place too.
  static const std::vector<Control> &all();
  static const Control *find(uint32_t address);
};

} // namespace chroma::desktop
