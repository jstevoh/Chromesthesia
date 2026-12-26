// The patches, drones and effects that ship, and how a patch's settings become the engine's numbers and back. It follows
// ChromaKit's Patch.swift, Drone.swift and PatchFile.swift, and reads the same files.
#pragma once
#include "controls.hpp"
#include "json.hpp"
#include <filesystem>
#include <map>
#include <set>

namespace chroma::desktop {

struct Patch {
  std::string id, name, about;
  double trim = 0; // what brings it to the level of the others, in dB
  Json fields = Json(Json::Group());

  /// The heading it stands under.
  std::string group() const;
};

struct Drone {
  std::string kind, name; // a "preset" is the drone's sound alone, a "scene" brings its volume, room and sequence too
  double trim = 0;
  Json fields;
};

struct EffectSlot {
  struct Effect { std::string name; std::vector<std::string> sliders; };
  std::string name;
  std::vector<Effect> effects;
};

class Library {
public:
  /// The plug-in's own, read once from the folder `Resources` beside its code.
  static const Library &shipped();
  explicit Library(const std::filesystem::path &folder);

  /// The web's, and then those that play what only the app can. The two that listen for movement are not here: a
  /// picture stands still, and they would never sound.
  std::vector<Patch> patches;
  std::vector<Drone> drones;
  std::vector<EffectSlot> effects;
  /// Where the web starts each setting.
  Json start;
  int version = 1;
  double plainTrim = 0;
  /// The settings of a patch: those the web's format has and `own`, which only the app has. The web leaves those out
  /// and plays the rest.
  std::set<std::string, std::less<>> known, own, switches, nullable;
  /// Shipped patches that have another name now, by the one that songs were saved under.
  std::map<std::string, std::string, std::less<>> renamed;
  std::string formulas[2];
  std::filesystem::path folder;

  const Patch *patch(std::string_view id) const;
  /// Patches under their headings: the app's own, then the web's in its order.
  std::vector<std::pair<std::string, std::vector<const Patch *>>> grouped() const;
  const Drone *drone(const Json &fields) const;
  double trimOf(const Json &fields) const;

  /// Where a patch puts a number: where the web starts it if it doesn't say, or says something that makes no sense.
  double given(const Parameter &p, int nth, const Json &fields) const;
  /// Plays a patch: all its numbers, its path and its trims, heard at once.
  void load(ChromaEngine *engine, const Patch &patch) const;
  /// The patch with every number as it is now. What the engine doesn't know is kept as it came, and so is what nobody moved.
  Patch now(const ChromaEngine *engine, const Patch &patch) const;
  /// A shipped patch is the scanner's alone: it leaves the drone's settings as they are in `playing`, and switched off.
  Patch keepingDrone(const Patch &next, const Patch &playing) const;
  /// Only what a patch of ours can hold.
  Json clean(const Json &fields) const;
};

std::optional<std::string> contents(const std::filesystem::path &file, size_t most = 64u << 20);

} // namespace chroma::desktop
