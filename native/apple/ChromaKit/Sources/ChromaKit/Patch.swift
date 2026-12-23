import Foundation

/// A patch in the web app's saved format (src/patch/patchFormat.ts). Its fields are kept as
/// they came, also those the engine can't play yet, so that nothing is lost on the way through.
public struct Patch: Identifiable, @unchecked Sendable { // `fields` is JSON, made once and never changed
  /// A shipped patch's is its name; one that a person saved has one of its own.
  public let id: String
  public let name: String
  public let about: String
  /// What brings it to the level of the other patches, in dB (src/audio/levels.ts). A saved
  /// patch has that of the shipped one it was made from, whose name is in its `patchName`.
  public let trim: Double
  public let fields: [String: Any]

  public init(id: String? = nil, name: String, about: String = "", trim: Double? = nil, fields: [String: Any]) {
    self.id = id ?? name
    self.name = name
    self.about = about
    self.trim = trim ?? Self.trim(in: fields)
    self.fields = fields
  }

  /// The path of its points along one axis, or the web's own for a patch that has none.
  public func formula(_ axis: Engine.Axis) -> String {
    let key = axis == .x ? "formulaX" : "formulaY"
    return fields[key] as? String ?? PatchFormat.web.start[key] ?? ""
  }

  /// As on the web: a patch made from none of the shipped ones, or from one that is gone, has
  /// the trim of the plain settings.
  private static func trim(in fields: [String: Any]) -> Double {
    guard let from = fields["patchName"] else { return 0 }
    return shipped.first { $0.name == from as? String }?.trim ?? PatchFormat.web.plainTrim
  }

  /// The same for its drone, which was made from a drone preset or else from a scene.
  var droneTrim: Double {
    func trim(_ key: String, _ kind: Drone.Kind) -> Double? {
      (fields[key] as? String).map { name in Drone.shipped.first { $0.kind == kind && $0.name == name }?.trim ?? 0 }
    }
    return trim("dronePreset", .preset) ?? trim("dronePatch", .scene) ?? 0
  }

  /// The patches the app ships with, First Light in front.
  public static let shipped: [Patch] = contents(of: "patches").compactMap { one in
    guard let name = one["name"] as? String, let fields = one["data"] as? [String: Any] else { return nil }
    return Patch(name: name, about: one["description"] as? String ?? "", trim: (one["trim"] as? NSNumber)?.doubleValue ?? 0, fields: fields)
  }
}

/// The list in one of the kit's files.
private func contents(of file: String) -> [[String: Any]] {
  guard let url = Bundle.module.url(forResource: file, withExtension: "json"), let data = try? Data(contentsOf: url) else { return [] }
  return (try? JSONSerialization.jsonObject(with: data)) as? [[String: Any]] ?? []
}

/// A drone the app ships with. `fields` are the settings of a patch that it changes.
public struct Drone: @unchecked Sendable { // `fields` is JSON, made once and never changed
  /// A preset is the drone's sound alone; a scene brings its volume, effects and sequence too.
  public enum Kind: String, Sendable { case preset, scene }
  public let kind: Kind
  public let name: String
  public let about: String
  /// What brings it to the level of the others, in dB.
  public let trim: Double
  public let fields: [String: Any]

  public static let shipped: [Drone] = contents(of: "drones").compactMap { one in
    guard let kind = (one["kind"] as? String).flatMap(Kind.init), let name = one["name"] as? String, let fields = one["data"] as? [String: Any] else { return nil }
    return Drone(kind: kind, name: name, about: one["description"] as? String ?? "", trim: (one["trim"] as? NSNumber)?.doubleValue ?? 0, fields: fields)
  }
}

extension Engine {
  /// The device's own settings, which stay as they are when a patch loads.
  public static let deviceKeys: Set<String> = ["volume", "limiterCeiling"]
  /// What a saved patch has no place for.
  static let unsavedKeys = deviceKeys.union(["scannerTrim", "droneTrim"])

  /// Plays a patch. What it doesn't say goes back to its usual value; what makes no sense is
  /// left out and the rest still loads, as on the web.
  public func load(_ patch: Patch) {
    together(fresh: true) {
      for p in Parameter.all where !Self.deviceKeys.contains(p.key) {
        for voice in 0..<p.count { self[p, voice] = Self.value(of: p, voice: voice, in: patch.fields) ?? p.usual }
      }
      self[.named("scannerTrim")] = patch.trim
      self[.named("droneTrim")] = patch.droneTrim
      let plain = Patch(name: "", fields: [:])
      for axis in [Axis.x, .y] where (try? setFormula(patch.formula(axis), for: axis)) == nil { try? setFormula(plain.formula(axis), for: axis) }
    }
  }

  /// The patch with every control as it is now, to save or to send. What the engine doesn't
  /// know is kept as it came, and so is a number nobody moved.
  public func sound(of patch: Patch) -> Patch {
    var fields = patch.fields
    for (key, parts) in Self.settings where fields[key] == nil || isMoved(parts, from: patch) {
      // Another effect has other sliders: the last one's go.
      fields[key] = written(key, parts, over: hasOtherEffect(parts, than: patch) ? nil : fields[key])
    }
    return Patch(id: patch.id, name: patch.name, about: patch.about, trim: patch.trim, fields: fields)
  }
  /// Whether a control has moved since this patch was loaded.
  public func isMoved(from patch: Patch) -> Bool { Self.settings.values.contains { isMoved($0, from: patch) } }

  /// The engine's numbers by the setting of a patch that they are part of.
  private static let settings = Dictionary(grouping: Parameter.all.filter { !unsavedKeys.contains($0.key) }) { String($0.key.prefix { $0 != "." }) }

  private func hasOtherEffect(_ parts: [Parameter], than patch: Patch) -> Bool {
    parts.first?.effect.map { isMoved([$0], from: patch) } ?? false
  }
  private func isMoved(_ parts: [Parameter], from patch: Patch) -> Bool {
    hasOtherEffect(parts, than: patch) || parts.contains { p in
      (0..<p.count).contains { voice in
        let given = Self.value(of: p, voice: voice, in: patch.fields) ?? p.usual
        return self[p, voice] != min(p.range.upperBound, max(p.range.lowerBound, given))
      }
    }
  }

  private static let sequence = "droneSequencerVoices"

  private func written(_ key: String, _ parts: [Parameter], over old: Any?) -> Any {
    if let p = parts.first, let chooser = p.effect {
      var sliders = old as? [String: Any] ?? [:]
      for nth in 0..<p.count { if let slider = p.slider(nth, of: Int(self[chooser])) { sliders[slider.key] = self[p, nth] } }
      return sliders
    }
    let switches = PatchFormat.web.switches
    func word(_ p: Parameter, _ voice: Int) -> Any {
      let v = self[p, voice]
      if switches.contains(p.key) { return v >= 0.5 }
      guard !p.choices.isEmpty else { return v }
      let name = p.choices[Int(v)]
      if let number = Int(name) { return number } // 4, 8 or 16 voices
      return name
    }
    /// `path` is what is left of the parameter's name. "droneVoices.adsr.attack" is in each of the
    /// drone's voices, and "rack.cables.from" in each of the Rack's cables. The last of
    /// "droneSequencerVoices.pitch" is a list, of the voice's steps.
    func put(_ p: Parameter, at path: ArraySlice<String>, voice: Int? = nil, over old: Any?) -> Any {
      if p.count > 1, voice == nil, path.first != "cables" {
        let list = old as? [Any] ?? []
        return (0..<p.lists).map { put(p, at: path, voice: $0, over: $0 < list.count ? list[$0] : nil) }
      }
      guard let part = path.first else {
        guard p.hasSteps, let voice else { return word(p, voice ?? 0) }
        return (0..<Parameter.steps).map { word(p, voice * Parameter.steps + $0) }
      }
      var group = old as? [String: Any] ?? [:]
      group[part] = put(p, at: path.dropFirst(), voice: voice, over: group[part])
      return group
    }
    let all = parts.reduce(old) { put($1, at: $1.key.split(separator: ".").map(String.init).dropFirst(), over: $0) }
    if key == Self.sequence, let voices = all as? [[String: Any]] {
      // The web's grid has a name for each voice, and takes none without.
      return voices.enumerated().map { nth, voice in voice.merging(["name": "Voice \(nth + 1)"]) { given, _ in given } }
    }
    guard key == "rack" || key.hasSuffix("Rack"), var rack = all as? [String: Any] else { return all ?? NSNull() as Any }
    if rack["model"] as? String == "none" { return NSNull() } // the Classic oscillators
    let cables = (rack["cables"] as? [[String: Any]] ?? []).filter { ($0["amount"] as? Double ?? 0) != 0 }
    if cables.isEmpty { rack["cables"] = nil } else { rack["cables"] = cables }
    return rack
  }

  /// Whether a patch's setting makes sense to the engine: all of a group or a list, or none of
  /// it, as on the web. True for one it has no number for.
  static func canRead(_ key: String, _ value: Any) -> Bool {
    if settings[key]?.first?.effect != nil { // an effect's sliders, by name: any names, as on the web
      guard let sliders = value as? [String: Any], sliders.count <= 16 else { return false }
      return sliders.allSatisfy { name, at in name.utf16.count <= 40 && (at as? NSNumber).map { !$0.isSwitch } ?? false }
    }
    for p in settings[key] ?? [] where !p.key.contains("ack.cables.") && !p.key.hasSuffix("ack.rate") { // older saves have none
      if p.count > 1, (value as? [Any])?.count != p.lists { return false }
      if p.hasSteps, let voices = value as? [[String: Any]], let part = p.key.split(separator: ".").last {
        guard voices.allSatisfy({ ($0[String(part)] as? [Any])?.count == Parameter.steps }) else { return false }
      }
      let isSwitch = PatchFormat.web.switches.contains(p.key)
      for voice in 0..<p.count {
        guard let found = found(p, voice: voice, in: [key: value]) else { return false }
        if p.choices.isEmpty { guard let number = found as? NSNumber, number.isSwitch == isSwitch else { return false } }
        // A name for a name, and a number for the number of voices.
        else if (found is String) == (Int(p.choices[0]) != nil) || Self.value(of: p, voice: voice, in: [key: value]) == nil { return false }
      }
    }
    guard key == sequence else { return true }
    return (value as? [[String: Any]])?.allSatisfy { ($0["name"] as? String).map { $0.utf16.count <= 80 } ?? false } ?? false
  }

  private static func found(_ p: Parameter, voice: Int, in fields: [String: Any]) -> Any? {
    var found: Any? = fields
    // A list in a voice holds its steps: "droneSequencerVoices.pitch" has sixteen in each of four voices.
    var places = p.hasSteps ? [voice / Parameter.steps, voice % Parameter.steps] : p.count > 1 ? [voice] : []
    for part in p.key.split(separator: ".") { // "rack.cables.from" is in each of the Rack's cables
      found = (found as? [String: Any])?[String(part)]
      if let list = found as? [Any] {
        guard let place = places.first, place < list.count else { return nil }
        found = list[place]
        places.removeFirst()
      }
    }
    return found
  }
  private static func value(of p: Parameter, voice: Int, in fields: [String: Any]) -> Double? {
    if let chooser = p.effect {
      // An effect's sliders have names in a patch and numbers in the engine.
      let effect = Int(value(of: chooser, voice: 0, in: fields) ?? chooser.usual)
      guard let slider = p.slider(voice, of: effect) else { return nil }
      return ((fields[p.key] as? [String: Any])?[slider.key] as? NSNumber)?.doubleValue ?? slider.usual
    }
    let found = found(p, voice: voice, in: fields)
    if !p.choices.isEmpty {
      let name = (found as? String) ?? (found as? NSNumber)?.stringValue
      return name.flatMap(p.choices.firstIndex(of:)).map(Double.init)
    }
    return (found as? NSNumber)?.doubleValue // true and false are 1 and 0
  }
}
